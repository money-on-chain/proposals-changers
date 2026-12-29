// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../interfaces/IChangeContract.sol";

interface IMocVendorsMaxMarkup {
  function setMaxMarkup(uint256 maxMarkup) external;
}

/// @notice Test changer used to exercise the complete ROC governance voting lifecycle.
contract MocVendorsSetMaxMarkupChanger is IChangeContract {
  IMocVendorsMaxMarkup public immutable MOC_VENDORS;
  uint256 public immutable NEW_MAX_MARKUP;

  constructor(IMocVendorsMaxMarkup mocVendors_, uint256 newMaxMarkup_) {
    MOC_VENDORS = mocVendors_;
    NEW_MAX_MARKUP = newMaxMarkup_;
  }

  function execute() external override {
    MOC_VENDORS.setMaxMarkup(NEW_MAX_MARKUP);
  }
}
