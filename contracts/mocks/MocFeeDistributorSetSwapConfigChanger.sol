// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../interfaces/IChangeContract.sol";

interface IMocFeeDistributorSwapConfig {
  function setSwapConfig(
    address tokenIn,
    address tokenOut,
    address mocSwapper,
    address priceProvider,
    uint256 orderThreshold,
    uint256 slippage
  ) external;
}

/// @notice Test changer used to exercise ROC governance updates on MocFeeDistributor.
contract MocFeeDistributorSetSwapConfigChanger is IChangeContract {
  IMocFeeDistributorSwapConfig public immutable DISTRIBUTOR;
  address public immutable TOKEN_IN;
  address public immutable TOKEN_OUT;
  address public immutable SWAPPER;
  address public immutable PRICE_PROVIDER;
  uint256 public immutable ORDER_THRESHOLD;
  uint256 public immutable SLIPPAGE;

  constructor(
    IMocFeeDistributorSwapConfig distributor_,
    address tokenIn_,
    address tokenOut_,
    address swapper_,
    address priceProvider_,
    uint256 orderThreshold_,
    uint256 slippage_
  ) {
    DISTRIBUTOR = distributor_;
    TOKEN_IN = tokenIn_;
    TOKEN_OUT = tokenOut_;
    SWAPPER = swapper_;
    PRICE_PROVIDER = priceProvider_;
    ORDER_THRESHOLD = orderThreshold_;
    SLIPPAGE = slippage_;
  }

  function execute() external override {
    DISTRIBUTOR.setSwapConfig(
      TOKEN_IN,
      TOKEN_OUT,
      SWAPPER,
      PRICE_PROVIDER,
      ORDER_THRESHOLD,
      SLIPPAGE
    );
  }
}
