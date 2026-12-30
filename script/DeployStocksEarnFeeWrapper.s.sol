// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MPGRStocksEarnFeeWrapper} from "../contracts/stocks-earn/MPGRStocksEarnFeeWrapper.sol";

/// @title DeployStocksEarnFeeWrapper
/// @notice Deploy the atomic fee wrapper for Stocks Earn (borrow/repay) on Base.
///
/// Usage (local or CI with a funded deployer key):
///   forge script script/DeployStocksEarnFeeWrapper.s.sol \
///     --rpc-url $BASE_RPC \
///     --private-key $DEPLOYER_PRIVATE_KEY \
///     --broadcast --verify
///
/// After deploy, update the address in lib/stocks-earn/constants.ts
/// (STOCKS_EARN_FEE_WRAPPER) and redeploy the frontend.
contract DeployStocksEarnFeeWrapper is Script {
    address internal constant SPOKE = 0x17905Db0e4A3514467539956c084180616AE7B8D;
    address internal constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant FEE_RECIPIENT = 0x96F7fb5C4277BD1190fb6eF4820eBC96bA6964A4;

    function run() external {
        require(block.chainid == 8453, "Base Mainnet only");

        vm.startBroadcast();
        MPGRStocksEarnFeeWrapper wrapper = new MPGRStocksEarnFeeWrapper(SPOKE, USDC, FEE_RECIPIENT);
        vm.stopBroadcast();

        console2.log("MPGRStocksEarnFeeWrapper deployed at", address(wrapper));
        console2.log("Fee recipient", FEE_RECIPIENT);
        console2.log("Fee bps", wrapper.FEE_BPS());
    }
}
