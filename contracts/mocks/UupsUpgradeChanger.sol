// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../interfaces/IChangeContract.sol";

interface IUupsUpgradeable {
  function upgradeTo(address newImplementation) external;
}

/// @notice Test changer used to exercise UUPS upgrades through ROC governance.
contract UupsUpgradeChanger is IChangeContract {
  IUupsUpgradeable public immutable PROXY;
  address public immutable NEW_IMPLEMENTATION;

  constructor(IUupsUpgradeable proxy_, address newImplementation_) {
    PROXY = proxy_;
    NEW_IMPLEMENTATION = newImplementation_;
  }

  function execute() external override {
    PROXY.upgradeTo(NEW_IMPLEMENTATION);
  }
}
