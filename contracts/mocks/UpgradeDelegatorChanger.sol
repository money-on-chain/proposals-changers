// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../interfaces/IChangeContract.sol";

interface IUpgradeDelegatorTarget {
  function upgrade(address proxy, address newImplementation) external;
}

/// @notice Test changer used to exercise TransparentProxy upgrades via UpgradeDelegator.
contract UpgradeDelegatorChanger is IChangeContract {
  IUpgradeDelegatorTarget public immutable UPGRADE_DELEGATOR;
  address public immutable PROXY;
  address public immutable NEW_IMPLEMENTATION;

  constructor(
    IUpgradeDelegatorTarget upgradeDelegator_,
    address proxy_,
    address newImplementation_
  ) {
    UPGRADE_DELEGATOR = upgradeDelegator_;
    PROXY = proxy_;
    NEW_IMPLEMENTATION = newImplementation_;
  }

  function execute() external override {
    UPGRADE_DELEGATOR.upgrade(PROXY, NEW_IMPLEMENTATION);
  }
}
