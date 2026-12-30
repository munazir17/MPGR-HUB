// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title MPGRStocksEarnFeeWrapper
/// @notice Atomic 0.25% USDC fee wrapper for Aave V4 Coinbase Stocks Spoke on Base.
///         Fee is taken inside the same transaction as borrow or repay and cannot be skipped.
///
///         Borrow: wrapper calls Spoke.borrow(..., onBehalfOf = user). Tokens arrive at the wrapper,
///                 fee is sent to the recipient, remainder to the user. Debt is created for the user.
///         Repay:  wrapper pulls (amount + fee) from the user, sends fee, then calls Spoke.repay on behalf of the user.
///
/// @dev    Immutable. No admin. No funds held between transactions.
contract MPGRStocksEarnFeeWrapper is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint16 public constant FEE_BPS = 25;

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

    function borrowWithFee(uint256 reserveId, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
        if (fee == 0) revert FeeRoundsToZero(amount);

        (bool ok,) = SPOKE.call(
            abi.encodeWithSignature("borrow(uint256,uint256,address)", reserveId, amount, msg.sender)
        );
        if (!ok) revert SpokeCallFailed();

        USDC.safeTransfer(FEE_RECIPIENT, fee);
        USDC.safeTransfer(msg.sender, amount - fee);

        emit BorrowWithFee(msg.sender, reserveId, amount, fee);
    }

    function repayWithFee(uint256 reserveId, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
        if (fee == 0) revert FeeRoundsToZero(amount);

        uint256 gross = amount + fee;
        USDC.safeTransferFrom(msg.sender, address(this), gross);
        USDC.safeTransfer(FEE_RECIPIENT, fee);

        USDC.forceApprove(SPOKE, amount);
        (bool ok,) = SPOKE.call(
            abi.encodeWithSignature("repay(uint256,uint256,address)", reserveId, amount, msg.sender)
        );
        if (!ok) revert SpokeCallFailed();

        USDC.forceApprove(SPOKE, 0);

        emit RepayWithFee(msg.sender, reserveId, amount, fee);
    }

    function quoteFee(uint256 amount) external pure returns (uint256 fee) {
        fee = (amount * FEE_BPS) / BPS_DENOMINATOR;
    }
}
