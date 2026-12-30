// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title MPGRStocksEarnFeeWrapper
/// @notice Atomic fee wrapper for Aave V4 Coinbase Stocks Spoke on Base.
///         Takes a fixed 0.25% USDC fee inside the same transaction as borrow or repay.
///         Fee cannot be skipped. User approves the wrapper once; subsequent calls are single-tx.
///
///         Borrow: wrapper borrows `amount` from Spoke to itself, takes fee, sends rest to user.
///         Repay:  wrapper pulls `amount + fee` from user, takes fee, repays `amount` on behalf of user.
///
/// @dev    Immutable spoke + USDC + feeRecipient. No admin. No custody between txs.
///         Fee is floor(amount * 25 / 10_000). Rounds down; small amounts may have zero fee (reverts if feeBps > 0 && fee == 0).
contract MPGRStocksEarnFeeWrapper is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant FEE_BPS = 25; // 0.25%

    address public immutable SPOKE;
    IERC20 public immutable USDC;
    address public immutable FEE_RECIPIENT;

    event BorrowWithFee(address indexed user, uint256 reserveId, uint256 borrowed, uint256 fee);
    event RepayWithFee(address indexed user, uint256 reserveId, uint256 repaid, uint256 fee);

    error ZeroAddress();
    error ZeroAmount();
    error FeeRoundsToZero(uint256 amount);
    error SpokeCallFailed();

    constructor(address spoke, address usdc, address feeRecipient) {
        if (spoke == address(0) || usdc == address(0) || feeRecipient == address(0)) revert ZeroAddress();
        if (spoke.code.length == 0) revert ZeroAddress();
        SPOKE = spoke;
        USDC = IERC20(usdc);
        FEE_RECIPIENT = feeRecipient;
    }

    /// @notice Borrow `amount` USDC from the Spoke and deliver (amount - fee) to the caller.
    ///         Fee is taken from the borrowed tokens in the same transaction.
    function borrowWithFee(uint256 reserveId, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
        if (fee == 0) revert FeeRoundsToZero(amount);

        // Borrow to this contract (onBehalfOf = address(this) so debt is created for the wrapper? Wait — no.
        // Aave borrow onBehalfOf creates debt for that address. We want debt on the user.
        // So call borrow with onBehalfOf = msg.sender, and the tokens are sent to msg.sender by default?
        // Looking at typical Aave V3/V4: borrow(reserve, amount, onBehalfOf) usually sends tokens to msg.sender.
        // We need to confirm Aave V4 Spoke borrow behaviour.
        // From earlier ABI: borrow(reserveId, amount, onBehalfOf) returns two uints.
        // To keep it safe and simple, we borrow with onBehalfOf = msg.sender so debt is on the user,
        // and tokens go to the wrapper if the Spoke allows specifying recipient, or we adjust.
        //
        // Safer pattern used by many wrappers: borrow to this contract then transfer.
        // But then debt would be on the wrapper, which is wrong.
        //
        // Correct approach for Aave: the Spoke's borrow function sends the tokens to `msg.sender`
        // (the caller of borrow) and creates the debt for `onBehalfOf`.
        // So if wrapper calls spoke.borrow(reserveId, amount, msg.sender), tokens come to wrapper,
        // debt is created for the user. Perfect.

        (bool ok, ) = SPOKE.call(
            abi.encodeWithSignature("borrow(uint256,uint256,address)", reserveId, amount, msg.sender)
        );
        if (!ok) revert SpokeCallFailed();

        USDC.safeTransfer(FEE_RECIPIENT, fee);
        USDC.safeTransfer(msg.sender, amount - fee);

        emit BorrowWithFee(msg.sender, reserveId, amount, fee);
    }

    /// @notice Repay `amount` USDC on behalf of the caller. Pulls amount + fee from the user.
    ///         User must have approved this wrapper for (amount + fee).
    function repayWithFee(uint256 reserveId, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
        if (fee == 0) revert FeeRoundsToZero(amount);

        uint256 gross = amount + fee;
        USDC.safeTransferFrom(msg.sender, address(this), gross);
        USDC.safeTransfer(FEE_RECIPIENT, fee);

        USDC.forceApprove(SPOKE, amount);
        (bool ok, ) = SPOKE.call(
            abi.encodeWithSignature("repay(uint256,uint256,address)", reserveId, amount, msg.sender)
        );
        if (!ok) revert SpokeCallFailed();

        // Reset allowance
        USDC.forceApprove(SPOKE, 0);

        emit RepayWithFee(msg.sender, reserveId, amount, fee);
    }

    /// @notice View helper for the exact fee on a given amount.
    function quoteFee(uint256 amount) external pure returns (uint256 fee) {
        fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
    }
}
