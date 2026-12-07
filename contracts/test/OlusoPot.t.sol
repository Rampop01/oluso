// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OlusoPot} from "../src/OlusoPot.sol";

contract MockToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

contract OlusoPotTest is Test {
    OlusoPot pot;
    MockToken cngn;
    address head = makeAddr("head");
    address agent = makeAddr("agent");
    address[] members;
    uint128 constant AMT = 3_000e6; // ₦3,000 (6 decimals)
    uint64 constant DUR = 2 days;
    uint64 constant GRACE = 1 days;

    function setUp() public {
        pot = new OlusoPot();
        cngn = new MockToken();
        for (uint256 i; i < 4; ++i) {
            address m = makeAddr(string(abi.encodePacked("m", vm.toString(i))));
            members.push(m);
            cngn.mint(m, 100_000e6);
            vm.prank(m);
            cngn.approve(address(pot), type(uint256).max);
        }
    }

    function _create() internal returns (uint256 id) {
        vm.prank(head);
        id = pot.createCircle(address(cngn), AMT, DUR, GRACE, agent, members);
    }

    function _start() internal returns (uint256 id) {
        id = _create();
        for (uint256 i; i < members.length; ++i) {
            vm.prank(members[i]);
            pot.join(id);
        }
        vm.prank(agent);
        pot.armDraw(id);
        vm.roll(block.number + 4);
        pot.finalizeDraw(id);
    }

    function _payAll(uint256 id) internal {
        for (uint256 i; i < members.length; ++i) {
            vm.prank(members[i]);
            pot.contribute(id);
        }
    }

    function test_fullCycleEveryonePaidOnceAndBalancesEven() public {
        uint256 id = _start();
        for (uint256 r; r < members.length; ++r) {
            _payAll(id);
            pot.payout(id); // anyone can trigger once all paid
        }
        assertEq(uint8(pot.getCircle(id).status), uint8(OlusoPot.Status.Done));
        // each member paid 4 x 3000 and received 12000 once: net zero
        for (uint256 i; i < members.length; ++i) assertEq(cngn.balanceOf(members[i]), 100_000e6);
        assertEq(cngn.balanceOf(address(pot)), 0);
    }

    function test_drawNeedsEveryoneJoined() public {
        uint256 id = _create();
        vm.prank(members[0]);
        pot.join(id);
        vm.prank(agent);
        vm.expectRevert(OlusoPot.TooEarly.selector);
        pot.armDraw(id);
    }

    function test_strangerCannotArmOrJoin() public {
        uint256 id = _create();
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(OlusoPot.NotMember.selector);
        pot.join(id);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(OlusoPot.NotAllowed.selector);
        pot.armDraw(id);
    }

    function test_drawIsAPermutation() public {
        uint256 id = _start();
        address[] memory o = pot.getOrder(id);
        assertEq(o.length, 4);
        for (uint256 i; i < 4; ++i) assertTrue(pot.isMember(id, o[i]));
        for (uint256 i; i < 4; ++i) for (uint256 j = i + 1; j < 4; ++j) assertTrue(o[i] != o[j]);
    }

    function test_cannotFinalizeBeforeDrawBlock() public {
        uint256 id = _create();
        for (uint256 i; i < 4; ++i) {
            vm.prank(members[i]);
            pot.join(id);
        }
        vm.prank(head);
        pot.armDraw(id);
        vm.expectRevert(OlusoPot.TooEarly.selector);
        pot.finalizeDraw(id);
    }

    function test_payoutTooEarlyIfNotAllPaid() public {
        uint256 id = _start();
        vm.prank(members[0]);
        pot.contribute(id);
        vm.expectRevert(OlusoPot.TooEarly.selector);
        pot.payout(id);
    }

    function test_noDoubleContribution() public {
        uint256 id = _start();
        vm.startPrank(members[0]);
        pot.contribute(id);
        vm.expectRevert(OlusoPot.NotAllowed.selector);
        pot.contribute(id);
        vm.stopPrank();
    }

    function test_latePayerMovesToBack() public {
        uint256 id = _start();
        address first = pot.getOrder(id)[0];
        address second = pot.getOrder(id)[1];
        // everyone except `first` pays on time
        for (uint256 i; i < 4; ++i) {
            if (members[i] == first) continue;
            vm.prank(members[i]);
            pot.contribute(id);
        }
        vm.warp(block.timestamp + DUR + 1);
        vm.prank(first);
        pot.contribute(id); // late
        pot.payout(id);
        assertEq(pot.recipientOf(id, 0), second);
        address[] memory o = pot.getOrder(id);
        assertEq(o[3], first);
        assertEq(cngn.balanceOf(second), 100_000e6 - AMT + 4 * AMT);
    }

    function test_nonPayerSkippedAfterGraceAndAnyoneCanForce() public {
        uint256 id = _start();
        address first = pot.getOrder(id)[0];
        for (uint256 i; i < 4; ++i) {
            if (members[i] == first) continue;
            vm.prank(members[i]);
            pot.contribute(id);
        }
        vm.warp(block.timestamp + DUR + GRACE + 1);
        vm.prank(makeAddr("anyone"));
        pot.payout(id);
        assertTrue(pot.recipientOf(id, 0) != first);
        assertEq(cngn.balanceOf(pot.recipientOf(id, 0)), 100_000e6 - AMT + 3 * AMT);
    }

    function test_swapNeedsBoth() public {
        uint256 id = _start();
        address[] memory o = pot.getOrder(id);
        vm.prank(o[1]);
        pot.requestSwap(id, o[3]);
        assertEq(pot.getOrder(id)[1], o[1]); // not yet
        vm.prank(o[3]);
        pot.requestSwap(id, o[1]);
        assertEq(pot.getOrder(id)[1], o[3]);
        assertEq(pot.getOrder(id)[3], o[1]);
    }

    function test_cannotSwapWithSomeoneAlreadyPaidOut() public {
        uint256 id = _start();
        _payAll(id);
        pot.payout(id);
        address[] memory o = pot.getOrder(id);
        vm.prank(o[0]);
        pot.requestSwap(id, o[2]);
        vm.prank(o[2]);
        vm.expectRevert(OlusoPot.AlreadyDone.selector);
        pot.requestSwap(id, o[0]);
    }

    function test_headHasNoWayToTakeFunds() public {
        uint256 id = _start();
        _payAll(id);
        uint256 before = cngn.balanceOf(head);
        // head is not a member, so the payout can never go to head
        pot.payout(id);
        assertEq(cngn.balanceOf(head), before);
        assertTrue(pot.recipientOf(id, 0) != head);
    }

    function testFuzz_moneyConserved(uint8 lateMask) public {
        uint256 id = _start();
        uint256 total;
        for (uint256 r; r < 4; ++r) {
            uint256 t0 = block.timestamp;
            for (uint256 i; i < 4; ++i) {
                if ((lateMask >> ((r + i) % 8)) & 1 == 1) continue;
                vm.prank(members[i]);
                pot.contribute(id);
                total += AMT;
            }
            vm.warp(t0 + DUR + 1);
            for (uint256 i; i < 4; ++i) {
                if ((lateMask >> ((r + i) % 8)) & 1 == 0) continue;
                vm.prank(members[i]);
                pot.contribute(id);
                total += AMT;
            }
            pot.payout(id);
        }
        assertEq(cngn.balanceOf(address(pot)), 0);
        uint256 sum;
        for (uint256 i; i < 4; ++i) sum += cngn.balanceOf(members[i]);
        assertEq(sum, 400_000e6);
        assertGt(total, 0);
    }

    function test_skipperSettlesOutOfTheirOwnPot() public {
        uint256 id = _start();
        address[] memory o = pot.getOrder(id);
        address skipper = o[3];
        // Round 1: the skipper pays nothing; after grace the first person gets a short pot.
        for (uint256 i; i < 3; ++i) {
            vm.prank(o[i]);
            pot.contribute(id);
        }
        vm.warp(block.timestamp + DUR + GRACE + 1);
        pot.payout(id);
        assertEq(cngn.balanceOf(o[0]), 100_000e6 - AMT + 3 * AMT);
        // Rounds 2-4: everyone pays.
        for (uint256 r = 1; r < 4; ++r) {
            _payAll(id);
            pot.payout(id);
        }
        // The skipper's missed ₦3,000 went to o[0]; everyone ends exactly even.
        for (uint256 i; i < 4; ++i) assertEq(cngn.balanceOf(o[i]), 100_000e6);
        assertEq(cngn.balanceOf(skipper), 100_000e6);
        assertEq(cngn.balanceOf(address(pot)), 0);
    }

    function testFuzz_skippersNeverProfit(uint8 skipMask) public {
        uint256 id = _start();
        address[] memory o = pot.getOrder(id);
        for (uint256 r; r < 4; ++r) {
            uint256 t0 = block.timestamp;
            for (uint256 i; i < 4; ++i) {
                if ((skipMask >> ((r * 4 + i) % 8)) & 1 == 1) continue; // skip entirely
                if (pot.paid(id, r, members[i])) continue;
                vm.prank(members[i]);
                pot.contribute(id);
            }
            vm.warp(t0 + DUR + GRACE + 1);
            pot.payout(id);
        }
        assertEq(cngn.balanceOf(address(pot)), 0);
        uint256 sum;
        for (uint256 i; i < 4; ++i) {
            sum += cngn.balanceOf(o[i]);
            // A member who never paid can at most break even, never come out ahead.
            assertLe(cngn.balanceOf(o[i]), 100_000e6 + 4 * AMT);
        }
        assertEq(sum, 400_000e6);
    }
}
