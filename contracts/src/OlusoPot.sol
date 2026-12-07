// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title OlusoPot
/// @notice Rotating savings circles (ajo / esusu) whose pot nobody can take.
///         Every circle pays each round's pot to exactly one member, in an
///         order drawn from a future block hash. There is no owner and no
///         withdraw function: the only way money leaves is `payout`.
contract OlusoPot {
    uint256 public constant DRAW_DELAY = 3; // blocks between arming and using the draw
    uint256 public constant MAX_MEMBERS = 30;

    enum Status {
        Inviting, // waiting for every invited member to join
        Drawing, // draw block armed, waiting for it to be mined
        Active, // rounds running
        Done // every member has received the pot once
    }

    struct Circle {
        address token; // cNGN
        address head; // the person who set the circle up
        address agent; // Oluso's wallet; can arm the draw
        uint128 amount; // contribution per member per round (token units)
        uint64 roundDuration; // seconds per round
        uint64 grace; // seconds after a deadline before anyone may force payout
        uint64 startTime; // set when the draw is finalised
        uint64 drawBlock;
        uint32 round; // current round, 0-based
        uint32 joinedCount;
        Status status;
    }

    Circle[] internal _circles;
    mapping(uint256 => address[]) internal _order; // payout order (invite order until drawn)
    mapping(uint256 => mapping(address => bool)) public isMember;
    mapping(uint256 => mapping(address => bool)) public joined;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) public paid; // id => round => member
    mapping(uint256 => mapping(uint256 => uint256)) public paidCount; // id => round => count
    mapping(uint256 => mapping(uint256 => uint256)) public collected; // id => round => amount
    mapping(uint256 => mapping(uint256 => address)) public recipientOf; // id => round => who got the pot
    mapping(uint256 => mapping(address => uint256)) public lateCount; // lifetime late payments
    mapping(uint256 => mapping(address => bool)) public penaltyPending; // late since last move-back
    mapping(uint256 => mapping(address => address)) public swapRequest; // id => member => wants to swap with

    event CircleCreated(uint256 indexed id, address indexed head, address token, uint256 amount, uint256 roundDuration, address[] members);
    event Joined(uint256 indexed id, address indexed member);
    event DrawArmed(uint256 indexed id, uint256 drawBlock);
    event DrawFinalized(uint256 indexed id, bytes32 seed, address[] order);
    event Contributed(uint256 indexed id, uint256 indexed round, address indexed member, uint256 amount, bool late);
    event MovedBack(uint256 indexed id, uint256 indexed round, address indexed member);
    event PaidOut(uint256 indexed id, uint256 indexed round, address indexed recipient, uint256 amount);
    event Swapped(uint256 indexed id, address indexed a, address indexed b);
    /// A member who skipped round `round` settles it out of their own pot, to that round's recipient.
    event Settled(uint256 indexed id, uint256 indexed round, address indexed member, address to, uint256 amount);
    event AgentChanged(uint256 indexed id, address agent);

    error NotMember();
    error BadStatus();
    error AlreadyDone();
    error NotAllowed();
    error TooEarly();
    error BadParams();
    error TransferFailed();

    // ---------------------------------------------------------------- setup

    function createCircle(
        address token,
        uint128 amount,
        uint64 roundDuration,
        uint64 grace,
        address agent,
        address[] calldata members
    ) external returns (uint256 id) {
        uint256 n = members.length;
        if (token == address(0) || amount == 0 || roundDuration == 0 || n < 2 || n > MAX_MEMBERS) revert BadParams();
        id = _circles.length;
        _circles.push(
            Circle({
                token: token,
                head: msg.sender,
                agent: agent,
                amount: amount,
                roundDuration: roundDuration,
                grace: grace,
                startTime: 0,
                drawBlock: 0,
                round: 0,
                joinedCount: 0,
                status: Status.Inviting
            })
        );
        for (uint256 i; i < n; ++i) {
            address m = members[i];
            if (m == address(0) || isMember[id][m]) revert BadParams();
            isMember[id][m] = true;
            _order[id].push(m);
        }
        emit CircleCreated(id, msg.sender, token, amount, roundDuration, members);
    }

    /// @notice An invited member agrees to the circle's terms.
    function join(uint256 id) external {
        Circle storage c = _circles[id];
        if (c.status != Status.Inviting) revert BadStatus();
        if (!isMember[id][msg.sender]) revert NotMember();
        if (joined[id][msg.sender]) revert NotAllowed();
        joined[id][msg.sender] = true;
        c.joinedCount++;
        emit Joined(id, msg.sender);
    }

    function setAgent(uint256 id, address agent) external {
        Circle storage c = _circles[id];
        if (msg.sender != c.head) revert NotAllowed();
        c.agent = agent;
        emit AgentChanged(id, agent);
    }

    // ----------------------------------------------------------------- draw

    /// @notice Fix the draw to a block that does not exist yet.
    function armDraw(uint256 id) external {
        Circle storage c = _circles[id];
        if (msg.sender != c.head && msg.sender != c.agent) revert NotAllowed();
        if (c.status != Status.Inviting) revert BadStatus();
        if (c.joinedCount != _order[id].length) revert TooEarly();
        c.status = Status.Drawing;
        c.drawBlock = uint64(block.number + DRAW_DELAY);
        emit DrawArmed(id, c.drawBlock);
    }

    /// @notice Shuffle the members with the draw block's hash. Anyone may call.
    ///         If the hash has aged out (256 blocks), the draw is re-armed.
    function finalizeDraw(uint256 id) external {
        Circle storage c = _circles[id];
        if (c.status != Status.Drawing) revert BadStatus();
        if (block.number <= c.drawBlock) revert TooEarly();
        bytes32 h = blockhash(c.drawBlock);
        if (h == bytes32(0)) {
            c.drawBlock = uint64(block.number + DRAW_DELAY);
            emit DrawArmed(id, c.drawBlock);
            return;
        }
        bytes32 seed = keccak256(abi.encode(h, id));
        address[] storage o = _order[id];
        for (uint256 i = o.length - 1; i > 0; --i) {
            uint256 j = uint256(keccak256(abi.encode(seed, i))) % (i + 1);
            (o[i], o[j]) = (o[j], o[i]);
        }
        c.status = Status.Active;
        c.startTime = uint64(block.timestamp);
        emit DrawFinalized(id, seed, o);
    }

    // --------------------------------------------------------------- rounds

    function deadline(uint256 id, uint256 round) public view returns (uint256) {
        Circle storage c = _circles[id];
        return uint256(c.startTime) + (round + 1) * uint256(c.roundDuration);
    }

    /// @notice Pay this round's contribution. The caller must have approved
    ///         `amount` of the circle's token to this contract.
    function contribute(uint256 id) external {
        Circle storage c = _circles[id];
        if (c.status != Status.Active) revert BadStatus();
        if (!isMember[id][msg.sender]) revert NotMember();
        uint256 r = c.round;
        if (paid[id][r][msg.sender]) revert NotAllowed();

        bool late = block.timestamp > deadline(id, r);
        paid[id][r][msg.sender] = true;
        paidCount[id][r]++;
        collected[id][r] += c.amount;
        if (late) {
            lateCount[id][msg.sender]++;
            penaltyPending[id][msg.sender] = true;
        }
        if (!IERC20(c.token).transferFrom(msg.sender, address(this), c.amount)) revert TransferFailed();
        emit Contributed(id, r, msg.sender, c.amount, late);
    }

    /// @notice Send this round's pot to the next member in good standing.
    ///         Callable by anyone once everyone has paid, or once the deadline
    ///         plus grace has passed, so the pot can never be stuck.
    function payout(uint256 id) external {
        Circle storage c = _circles[id];
        if (c.status != Status.Active) revert BadStatus();
        uint256 r = c.round;
        address[] storage o = _order[id];
        uint256 n = o.length;
        if (paidCount[id][r] < n && block.timestamp <= deadline(id, r) + c.grace) revert TooEarly();

        // Members who paid late, or have not paid this round, move to the
        // back of the queue, as long as someone in good standing is behind them.
        for (uint256 tries; tries < n - r; ++tries) {
            address cand = o[r];
            if (paid[id][r][cand] && !penaltyPending[id][cand]) break;
            if (!_someoneGoodBehind(id, r)) break;
            penaltyPending[id][cand] = false;
            for (uint256 k = r; k < n - 1; ++k) o[k] = o[k + 1];
            o[n - 1] = cand;
            emit MovedBack(id, r, cand);
        }

        address to = o[r];
        uint256 amount = collected[id][r];
        recipientOf[id][r] = to;
        c.round = uint32(r + 1);
        if (r + 1 == n) c.status = Status.Done;

        // Skipped a round? That contribution comes out of your pot and goes to
        // whoever was short-changed in that round. Nobody collects without paying in.
        for (uint256 q; q < r && amount >= c.amount; ++q) {
            if (paid[id][q][to]) continue;
            address shorted = recipientOf[id][q];
            paid[id][q][to] = true;
            if (shorted == to) continue;
            amount -= c.amount;
            if (!IERC20(c.token).transfer(shorted, c.amount)) revert TransferFailed();
            emit Settled(id, q, to, shorted, c.amount);
        }

        if (amount > 0 && !IERC20(c.token).transfer(to, amount)) revert TransferFailed();
        emit PaidOut(id, r, to, amount);
    }

    /// @notice Ask to swap turns with `other`. Swaps when both have asked.
    function requestSwap(uint256 id, address other) external {
        Circle storage c = _circles[id];
        if (c.status != Status.Active) revert BadStatus();
        if (!isMember[id][msg.sender] || !isMember[id][other] || other == msg.sender) revert NotMember();
        if (swapRequest[id][other] != msg.sender) {
            swapRequest[id][msg.sender] = other;
            return;
        }
        address[] storage o = _order[id];
        (uint256 a, uint256 b) = (_indexOf(id, msg.sender), _indexOf(id, other));
        if (a < c.round || b < c.round) revert AlreadyDone(); // one of them already received
        (o[a], o[b]) = (o[b], o[a]);
        delete swapRequest[id][other];
        delete swapRequest[id][msg.sender];
        emit Swapped(id, msg.sender, other);
    }

    // ---------------------------------------------------------------- views

    function circleCount() external view returns (uint256) {
        return _circles.length;
    }

    function getCircle(uint256 id) external view returns (Circle memory) {
        return _circles[id];
    }

    function getOrder(uint256 id) external view returns (address[] memory) {
        return _order[id];
    }

    // ------------------------------------------------------------- internal

    function _someoneGoodBehind(uint256 id, uint256 r) internal view returns (bool) {
        address[] storage o = _order[id];
        for (uint256 k = r + 1; k < o.length; ++k) {
            if (paid[id][r][o[k]] && !penaltyPending[id][o[k]]) return true;
        }
        return false;
    }

    function _indexOf(uint256 id, address m) internal view returns (uint256) {
        address[] storage o = _order[id];
        for (uint256 k; k < o.length; ++k) if (o[k] == m) return k;
        revert NotMember();
    }
}
