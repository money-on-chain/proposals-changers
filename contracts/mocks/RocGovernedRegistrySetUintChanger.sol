// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../interfaces/IChangeContract.sol";

interface IUintRegistry {
  function setUint(bytes32 key, uint248 value) external;
}

/**
 * @dev Test-only changer used to verify that ROC governance can modify its own registry.
 */
contract RocGovernedRegistrySetUintChanger is IChangeContract {
  IUintRegistry public immutable REGISTRY;
  bytes32 public immutable KEY;
  uint248 public immutable VALUE;

  constructor(IUintRegistry registry_, bytes32 key_, uint248 value_) {
    REGISTRY = registry_;
    KEY = key_;
    VALUE = value_;
  }

  function execute() external override {
    REGISTRY.setUint(KEY, VALUE);
  }
}
