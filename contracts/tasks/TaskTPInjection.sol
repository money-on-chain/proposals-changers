// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { ITask } from "@moc/oracles/contracts/ITask.sol";

interface ITPInjector {
  function canInjectTP() external view returns (bool);
  function mocLendingManager() external view returns (address);
  function tpToken() external view returns (address);
}

interface IMocLendingManager {
  function getNextInjectionTime(address tpToken_) external view returns (uint256);
  function triggerTPInjection(address tpToken_) external;
}

/**
 * @title TaskTPInjection
 * @notice Fallback task that triggers periodic TP injection for a lending pool once the
 *         injector reports readiness and `gracePeriod` has elapsed past `nextInjectionTime`,
 *         giving TaskBitProInterestAndDistribute priority to execute atomically first.
 */
contract TaskTPInjection is ITask {
  error InvalidAddress();

  ITPInjector public immutable tpInjector;
  IMocLendingManager public immutable lendingManager;
  address public immutable tpToken;
  uint256 public immutable gracePeriod;

  constructor(address tpInjector_, uint256 gracePeriod_) {
    if (tpInjector_ == address(0)) revert InvalidAddress();
    ITPInjector injector = ITPInjector(tpInjector_);
    address manager = injector.mocLendingManager();
    address tp = injector.tpToken();
    if (manager == address(0) || tp == address(0)) revert InvalidAddress();

    tpInjector = injector;
    lendingManager = IMocLendingManager(manager);
    tpToken = tp;
    gracePeriod = gracePeriod_;
  }

  /// @inheritdoc ITask
  function checkTask() external view returns (bool) {
    if (!tpInjector.canInjectTP()) return false;
    return block.timestamp >= lendingManager.getNextInjectionTime(tpToken) + gracePeriod;
  }

  /// @inheritdoc ITask
  function runTask() external {
    lendingManager.triggerTPInjection(tpToken);
  }
}
