// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {ShroudPool, IHonkVerifier} from "../src/ShroudPool.sol";
import {ITapeOutFactory} from "../src/tapeout/ITapeOut.sol";
import {NetlistLib} from "../src/tapeout/NetlistLib.sol";
import {TestUSD} from "./mocks/TestUSD.sol";

/// @dev Accepts or rejects every proof, and records the public inputs it was shown.
contract MockVerifier is IHonkVerifier {
    bool public accept = true;
    bytes32[] public seen;

    function setAccept(bool a) external {
        accept = a;
    }

    function verify(bytes calldata, bytes32[] calldata publicInputs) external view returns (bool) {
        publicInputs; // the pool logic under test does not depend on the proof here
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
    MockTapeOut tape;
    TestUSD usd;
    address operator = address(0x0b);
    address alice = address(0xa11ce);
    address bob = address(0xb0b);

    function setUp() public {
        verifier = new MockVerifier();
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
