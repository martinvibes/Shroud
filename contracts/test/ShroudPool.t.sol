// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {ShroudPool, IHonkVerifier} from "../src/ShroudPool.sol";
import {ITapeOutFactory} from "../src/tapeout/ITapeOut.sol";
import {NetlistLib} from "../src/tapeout/NetlistLib.sol";
import {TestUSD} from "./mocks/TestUSD.sol";

/// @dev Accepts or rejects every proof. A test can also tell it which public inputs to expect,
///      and it then rejects a proof that is shown anything else.
contract MockVerifier is IHonkVerifier {
    bool public accept = true;
    uint256 public wantLength; // 0 means any length
    uint256[] internal _at;
    bytes32[] internal _want;

    function setAccept(bool a) external {
        accept = a;
    }

    function expectLength(uint256 n) external {
        wantLength = n;
    }

    function expect(uint256 at, bytes32 value) external {
        _at.push(at);
        _want.push(value);
    }

    function expect(uint256 at, uint256 value) external {
        _at.push(at);
        _want.push(bytes32(value));
    }

    function verify(bytes calldata, bytes32[] calldata publicInputs) external view returns (bool) {
        if (wantLength != 0 && publicInputs.length != wantLength) return false;
        for (uint256 i = 0; i < _at.length; ++i) {
            if (publicInputs[_at[i]] != _want[i]) return false;
        }
        return accept;
    }
}

/// @dev A stand-in TapeOut factory and processor whose netlists the test can change.
contract MockTapeOut is ITapeOutFactory {
    struct Chip {
        bytes netlist;
        uint32 nIn;
        uint32 nOut;
        uint32 nState;
    }

    mapping(uint256 => Chip) public chips;
    bool public registered = true;

    function set(uint256 id, bytes memory netlist, uint32 nIn, uint32 nOut, uint32 nState) external {
        chips[id] = Chip(netlist, nIn, nOut, nState);
    }

    function setRegistered(bool r) external {
        registered = r;
    }

    function isCPU(address processor) external view returns (bool) {
        return registered && processor == address(this);
    }

    function circuitInfo(uint256 id) external view returns (uint32, uint32, uint32, uint32) {
        Chip storage c = chips[id];
        return (c.nIn, c.nOut, c.nState, uint32(c.netlist.length / 7));
    }

    function netlist(uint256 id) external view returns (bytes memory) {
        return chips[id].netlist;
    }
}

/// @notice Pool logic that does not depend on the proof system: registration, caps, access
///         control, inbox accounting and how the rulebook is pinned. Proofs are covered by
///         the end-to-end run in `sdk/scripts/e2e-fork.ts`.
contract ShroudPoolTest is Test {
    // A point on Grumpkin (the generator) and one that is not on the curve.
    bytes32 constant GX = bytes32(uint256(1));
    bytes32 constant GY = bytes32(uint256(17631683881184975370165255887551781615748388533673675138860));

    // NAND(2,3), NAND(10,10): a valid NAND-only netlist for 8 inputs.
    bytes constant RULE = hex"00000002000003" hex"0000000a00000a";

    ShroudPool pool;
    MockVerifier verifier;
    MockVerifier payrollVerifier;
    MockTapeOut tape;
    TestUSD usd;
    address operator = address(0x0b);
    address alice = address(0xa11ce);
    address bob = address(0xb0b);
    address carol = address(0xca701);

    event PaidMany(address indexed account, bytes32 commit, uint256 collected, uint256 firstSent, uint256 payments);

    function setUp() public {
        verifier = new MockVerifier();
        payrollVerifier = new MockVerifier();
        tape = new MockTapeOut();
        usd = new TestUSD();
        tape.set(1, RULE, 8, 1, 0);
        pool = new ShroudPool(_config(1));
        usd.mint(alice, 1_000e6);
        vm.prank(alice);
        usd.approve(address(pool), type(uint256).max);
    }

    function _config(uint256 ruleId) internal view returns (ShroudPool.Config memory) {
        return ShroudPool.Config({
            token: address(usd),
            verifier: verifier,
            payrollVerifier: payrollVerifier,
            factory: tape,
            ruleProcessor: address(tape),
            ruleId: ruleId,
            auditorPkX: GX,
            auditorPkY: GY,
            t1: 5e6,
            t2: 20e6,
            dailyLimit: 50e6,
            accountCap: 100e6,
            poolCap: 150e6,
            ruleDelay: 1 hours,
            operator: operator
        });
    }

    function _register(address who) internal {
        vm.prank(who);
        pool.register(GX, GY);
    }

    function _noPayment() internal pure returns (ShroudPool.Payment memory p) {}

    /// @dev A hidden payment to `to` whose stored fields are all derived from `seed`.
    function _payment(address to, uint256 seed) internal pure returns (ShroudPool.Payment memory p) {
        p.to = to;
        p.commitment = bytes32(seed);
        p.ephX = bytes32(seed + 1);
        p.ephY = bytes32(seed + 2);
        p.ctR0 = bytes32(seed + 3);
        p.ctR1 = bytes32(seed + 4);
        p.ctA0 = bytes32(seed + 5);
        p.ctA1 = bytes32(seed + 6);
        p.ctA2 = bytes32(seed + 7);
    }

    function _run(address a, address b) internal pure returns (ShroudPool.Payment[] memory pays) {
        pays = new ShroudPool.Payment[](2);
        pays[0] = _payment(a, 100);
        pays[1] = _payment(b, 200);
    }

    // ---------------------------------------------------------- registration

    function test_registerOnce() public {
        _register(alice);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.AlreadyRegistered.selector);
        pool.register(GX, GY);
    }

    function test_registerRejectsAKeyThatIsNotOnTheCurve() public {
        vm.prank(alice);
        vm.expectRevert(ShroudPool.BadKey.selector);
        pool.register(GX, bytes32(uint256(GY) + 1));
    }

    // --------------------------------------------------------------- deposit

    function test_depositGoesToTheInboxAsAPublicEntry() public {
        _register(alice);
        vm.prank(alice);
        pool.deposit(alice, 40e6);
        assertEq(usd.balanceOf(address(pool)), 40e6);
        assertEq(pool.inboxLength(alice), 1);
        ShroudPool.Note[] memory notes = pool.inbox(alice, 0, 10);
        assertEq(notes.length, 1);
        assertTrue(notes[0].isPublic);
        assertEq(uint256(notes[0].value), 40e6);
        assertEq(notes[0].from, alice);
    }

    function test_depositNeedsARegisteredRecipient() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotRegistered.selector, bob));
        pool.deposit(bob, 1e6);
    }

    function test_depositRespectsTheAccountCap() public {
        _register(alice);
        vm.startPrank(alice);
        pool.deposit(alice, 100e6);
        vm.expectRevert(ShroudPool.OverAccountCap.selector);
        pool.deposit(alice, 1);
        vm.stopPrank();
    }

    function test_depositRespectsThePoolCap() public {
        _register(alice);
        _register(bob);
        vm.startPrank(alice);
        pool.deposit(alice, 100e6);
        vm.expectRevert(ShroudPool.OverPoolCap.selector);
        pool.deposit(bob, 51e6);
        vm.stopPrank();
    }

    function test_depositBlockedWhilePaused() public {
        _register(alice);
        vm.prank(operator);
        pool.setPaused(true);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.PoolPaused.selector);
        pool.deposit(alice, 1e6);
    }

    // ------------------------------------------------------------------- act

    function test_actCollectsAndWithdraws() public {
        _register(alice);
        vm.startPrank(alice);
        pool.deposit(alice, 40e6);
        pool.act("", bytes32(uint256(123)), 1, _noPayment(), 15e6, bob);
        vm.stopPrank();
        (bytes32 commit,,, uint32 collected, uint32 actions,,,) = pool.accounts(alice);
        assertEq(uint256(commit), 123);
        assertEq(collected, 1);
        assertEq(actions, 1);
        assertEq(usd.balanceOf(bob), 15e6);
        assertEq(pool.withdrawn(alice), 15e6);
    }

    function test_actNeedsRegistration() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotRegistered.selector, alice));
        pool.act("", bytes32(uint256(1)), 0, _noPayment(), 0, alice);
    }

    function test_actCannotCollectMoreThanTheInboxHolds() public {
        _register(alice);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.NothingToCollect.selector);
        pool.act("", bytes32(uint256(1)), 1, _noPayment(), 0, alice);
    }

    function test_actRejectsAZeroOrOutOfFieldCommitment() public {
        _register(alice);
        vm.startPrank(alice);
        vm.expectRevert(ShroudPool.BadField.selector);
        pool.act("", bytes32(0), 0, _noPayment(), 0, alice);
        vm.expectRevert(ShroudPool.BadField.selector);
        pool.act("", bytes32(type(uint256).max), 0, _noPayment(), 0, alice);
        vm.stopPrank();
    }

    function test_actRevertsOnABadProof() public {
        _register(alice);
        verifier.setAccept(false);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.BadProof.selector);
        pool.act("", bytes32(uint256(1)), 0, _noPayment(), 0, alice);
    }

    function test_hiddenPaymentLandsInTheRecipientsInbox() public {
        _register(alice);
        _register(bob);
        ShroudPool.Payment memory p = _noPayment();
        p.to = bob;
        p.commitment = bytes32(uint256(777));
        vm.prank(alice);
        pool.act("", bytes32(uint256(1)), 0, p, 0, alice);
        ShroudPool.Note[] memory notes = pool.inbox(bob, 0, 1);
        assertFalse(notes[0].isPublic);
        assertEq(uint256(notes[0].value), 777);
        assertEq(notes[0].from, alice);
        (ShroudPool.SentRef[] memory refs,) = pool.sent(alice, 0, 5);
        assertEq(refs.length, 1);
        assertEq(refs[0].to, bob);
    }

    function test_hiddenPaymentNeedsARegisteredRecipient() public {
        _register(alice);
        ShroudPool.Payment memory p = _noPayment();
        p.to = bob;
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotRegistered.selector, bob));
        pool.act("", bytes32(uint256(1)), 0, p, 0, alice);
    }

    function test_frozenAccountCannotWithdraw() public {
        _register(alice);
        vm.prank(alice);
        pool.deposit(alice, 10e6);
        vm.prank(operator);
        pool.setFrozen(alice, true);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.AccountFrozen.selector);
        pool.act("", bytes32(uint256(1)), 1, _noPayment(), 1e6, alice);
    }

    // --------------------------------------------------------------- pay run

    function test_payRunDeliversEveryPaymentInOrder() public {
        _register(alice);
        _register(bob);
        _register(carol);
        ShroudPool.Payment[] memory pays = new ShroudPool.Payment[](3);
        pays[0] = _payment(bob, 100);
        pays[1] = _payment(carol, 200);
        pays[2] = _payment(bob, 300);

        vm.expectEmit(true, false, false, true, address(pool));
        emit PaidMany(alice, bytes32(uint256(9)), 0, 0, 3);
        vm.prank(alice);
        pool.payMany("", bytes32(uint256(9)), 0, pays);

        (bytes32 commit,,, uint32 collected, uint32 actions,,,) = pool.accounts(alice);
        assertEq(uint256(commit), 9);
        assertEq(collected, 0);
        assertEq(actions, 1, "a pay run is one action");

        assertEq(pool.inboxLength(bob), 2);
        assertEq(pool.inboxLength(carol), 1);
        ShroudPool.Note[] memory toBob = pool.inbox(bob, 0, 5);
        assertEq(uint256(toBob[0].value), 100);
        assertEq(uint256(toBob[1].value), 300);
        assertEq(uint256(toBob[1].ctA2), 307);
        assertEq(toBob[1].from, alice);
        assertFalse(toBob[1].isPublic);

        (ShroudPool.SentRef[] memory refs, ShroudPool.Note[] memory notes) = pool.sent(alice, 0, 5);
        assertEq(refs.length, 3);
        assertEq(refs[0].to, bob);
        assertEq(refs[1].to, carol);
        assertEq(refs[2].to, bob);
        assertEq(refs[2].index, 1);
        assertEq(uint256(notes[1].value), 200);
        assertEq(pool.hiddenLength(), 3, "the auditor's list has every line");
    }

    function test_payRunCanCollectFirst() public {
        _register(alice);
        _register(bob);
        vm.startPrank(alice);
        pool.deposit(alice, 40e6);
        pool.payMany("", bytes32(uint256(9)), 1, _run(bob, bob));
        vm.stopPrank();
        (,,, uint32 collected,,,,) = pool.accounts(alice);
        assertEq(collected, 1);
    }

    function test_payRunNeedsOneToTwelvePayments() public {
        _register(alice);
        _register(bob);
        vm.startPrank(alice);
        vm.expectRevert(ShroudPool.BadRunSize.selector);
        pool.payMany("", bytes32(uint256(9)), 0, new ShroudPool.Payment[](0));

        ShroudPool.Payment[] memory tooMany = new ShroudPool.Payment[](13);
        for (uint256 i = 0; i < 13; ++i) {
            tooMany[i] = _payment(bob, 100 * (i + 1));
        }
        vm.expectRevert(ShroudPool.BadRunSize.selector);
        pool.payMany("", bytes32(uint256(9)), 0, tooMany);

        ShroudPool.Payment[] memory full = new ShroudPool.Payment[](12);
        for (uint256 i = 0; i < 12; ++i) {
            full[i] = _payment(bob, 100 * (i + 1));
        }
        pool.payMany("", bytes32(uint256(9)), 0, full);
        vm.stopPrank();
        assertEq(pool.inboxLength(bob), 12);
    }

    function test_payRunNeedsEveryRecipientRegistered() public {
        _register(alice);
        _register(bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotRegistered.selector, carol));
        pool.payMany("", bytes32(uint256(9)), 0, _run(bob, carol));
        assertEq(pool.inboxLength(bob), 0, "nobody is paid if one line is bad");
    }

    function test_payRunNeedsARegisteredSender() public {
        _register(bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotRegistered.selector, alice));
        pool.payMany("", bytes32(uint256(9)), 0, _run(bob, bob));
    }

    function test_payRunRejectsAValueOutsideTheField() public {
        _register(alice);
        _register(bob);
        ShroudPool.Payment[] memory pays = _run(bob, bob);
        pays[1].ctA1 = bytes32(type(uint256).max);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.BadField.selector);
        pool.payMany("", bytes32(uint256(9)), 0, pays);
    }

    function test_payRunHasItsOwnVerifier() public {
        _register(alice);
        _register(bob);
        verifier.setAccept(false); // the single-payment verifier is not asked
        vm.prank(alice);
        pool.payMany("", bytes32(uint256(9)), 0, _run(bob, bob));

        payrollVerifier.setAccept(false);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.BadProof.selector);
        pool.payMany("", bytes32(uint256(10)), 0, _run(bob, bob));
    }

    function test_payRunFailsClosedIfTheRulebookNetlistChanges() public {
        _register(alice);
        _register(bob);
        tape.set(1, hex"00000002000002", 8, 1, 0);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.RulebookChanged.selector);
        pool.payMany("", bytes32(uint256(9)), 0, _run(bob, bob));
    }

    /// @dev The proof is checked against exactly these public inputs, in the order
    ///      `circuits/payroll/src/main.nr` declares them.
    function test_payRunShowsTheVerifierTheRightPublicInputs() public {
        _register(alice);
        _register(bob);
        _register(carol);
        vm.startPrank(operator);
        pool.setVerified(alice, true);
        pool.setVerified(carol, true);
        vm.stopPrank();
        vm.prank(alice);
        pool.deposit(alice, 40e6);

        MockVerifier v = payrollVerifier;
        v.expectLength(17 + 12 * 12 + 9 + 128);
        // opening
        v.expect(0, pool.poolId());
        v.expect(1, uint256(uint160(alice)));
        v.expect(2, uint256(0)); // a new account
        v.expect(3, uint256(9));
        v.expect(4, block.timestamp / 1 days);
        v.expect(5, uint256(1)); // one inbox entry collected
        v.expect(6, uint256(0));
        v.expect(9, uint256(1)); // it is a public deposit
        v.expect(13, uint256(40e6));
        // line 0: bob, not verified
        v.expect(17, uint256(1));
        v.expect(18, uint256(100));
        v.expect(19, uint256(101));
        v.expect(20, uint256(102));
        v.expect(21, GX);
        v.expect(22, GY);
        v.expect(23, uint256(103));
        v.expect(24, uint256(104));
        v.expect(25, uint256(105));
        v.expect(26, uint256(106));
        v.expect(27, uint256(107));
        v.expect(28, uint256(0));
        // line 1: carol, verified
        v.expect(29, uint256(1));
        v.expect(30, uint256(200));
        v.expect(40, uint256(1));
        // line 2 is unused
        for (uint256 i = 41; i < 53; ++i) {
            v.expect(i, uint256(0));
        }
        // after the 12 lines
        v.expect(161, GX); // auditor key
        v.expect(162, GY);
        v.expect(163, uint256(5e6));
        v.expect(164, uint256(20e6));
        v.expect(165, uint256(50e6));
        v.expect(166, uint256(1)); // sender verified
        v.expect(167, uint256(0)); // sender frozen
        v.expect(168, uint256(0)); // paused
        v.expect(169, uint256(2)); // gates in the rulebook
        v.expect(170, uint256(2 + (3 << 24))); // NAND(2, 3)
        v.expect(171, uint256(10 + (10 << 24))); // NAND(10, 10)
        v.expect(172, uint256(0));
        v.expect(297, uint256(0));

        vm.prank(alice);
        pool.payMany("", bytes32(uint256(9)), 1, _run(bob, carol));
        assertEq(pool.inboxLength(carol), 1);

        // And it really is checking: one more expectation that cannot hold makes it refuse.
        v.expect(168, uint256(1));
        vm.prank(alice);
        vm.expectRevert(ShroudPool.BadProof.selector);
        pool.payMany("", bytes32(uint256(10)), 0, _run(bob, carol));
    }

    // -------------------------------------------------------------- operator

    function test_onlyTheOperatorCanUseOperatorControls() public {
        vm.startPrank(alice);
        vm.expectRevert(ShroudPool.NotOperator.selector);
        pool.setVerified(alice, true);
        vm.expectRevert(ShroudPool.NotOperator.selector);
        pool.setFrozen(alice, true);
        vm.expectRevert(ShroudPool.NotOperator.selector);
        pool.setPaused(true);
        vm.expectRevert(ShroudPool.NotOperator.selector);
        pool.setLimits(1, 2, 3);
        vm.expectRevert(ShroudPool.NotOperator.selector);
        pool.proposeRule(address(tape), 1);
        vm.stopPrank();
    }

    function test_secondThresholdCannotBeBelowTheFirst() public {
        vm.prank(operator);
        vm.expectRevert(ShroudPool.BadLimits.selector);
        pool.setLimits(10e6, 5e6, 50e6);
    }

    // -------------------------------------------------------------- rulebook

    function test_rulebookIsPinnedByHash() public view {
        assertEq(pool.ruleHash(), keccak256(RULE));
        assertEq(pool.ruleNetlist(), RULE);
    }

    function test_actFailsClosedIfTheRulebookNetlistChanges() public {
        _register(alice);
        tape.set(1, hex"00000002000002", 8, 1, 0);
        vm.prank(alice);
        vm.expectRevert(ShroudPool.RulebookChanged.selector);
        pool.act("", bytes32(uint256(1)), 0, _noPayment(), 0, alice);
    }

    function test_ruleChangeWaitsForTheDelay() public {
        tape.set(2, hex"00000003000003", 8, 1, 0);
        vm.prank(operator);
        pool.proposeRule(address(tape), 2);
        vm.expectRevert(ShroudPool.RuleDelayNotOver.selector);
        pool.applyRule();
        vm.warp(block.timestamp + 1 hours);
        pool.applyRule(); // anyone may apply it once the delay has passed
        assertEq(pool.ruleId(), 2);
        assertEq(pool.ruleHash(), keccak256(hex"00000003000003"));
    }

    function test_rulebookMustHaveEightInputsOneOutputAndNoState() public {
        tape.set(3, RULE, 7, 1, 0);
        tape.set(4, RULE, 8, 2, 0);
        tape.set(5, RULE, 8, 1, 1);
        for (uint256 id = 3; id <= 5; ++id) {
            vm.prank(operator);
            vm.expectRevert(ShroudPool.BadRulebook.selector);
            pool.proposeRule(address(tape), id);
        }
    }

    function test_rulebookMustBeNandOnly() public {
        tape.set(6, hex"01000002000003", 8, 1, 0); // a LATCH-style opcode
        vm.prank(operator);
        vm.expectRevert(NetlistLib.NotNandOnly.selector);
        pool.proposeRule(address(tape), 6);
    }

    function test_rulebookMustLiveOnATapeOutProcessor() public {
        tape.setRegistered(false);
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(ShroudPool.NotAProcessor.selector, address(tape)));
        pool.proposeRule(address(tape), 1);
    }
}
