// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.24;

/// @notice Temporary implementation that keeps legacy proxies inert until upgradeAndCall initializes them.
contract RocProxyInitializationGuard {
  error InitializationPending();

  fallback() external payable {
    revert InitializationPending();
  }
}
