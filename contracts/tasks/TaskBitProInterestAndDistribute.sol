// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { ITask } from "@moc/oracles/contracts/ITask.sol";

interface IMocV1Interest {
  function paused() external view returns (bool);
  function isBitProInterestEnabled() external view returns (bool);
  function payBitProHoldersInterestPayment() external;
}

interface IBufferCoinbase {
  function getNumOutputs() external view returns (uint256);
  function isLiquidable() external view returns (bool);
  function isFlushable(uint256 i) external view returns (bool);
  function liquidate() external;
  function flush(uint256 i) external;
}

interface IMocLendingManager {
  function triggerTPInjection(address tpToken_) external;
}

/**
 * @title TaskBitProInterestAndDistribute
 * @notice Pays BitPro holders interest on MoC V1, liquidates and flushes all outputs of
 *         the BitPro interest BufferCoinbase, and attempts to trigger TP injection in the
 *         same transaction (wrapped in try/catch so a lending failure never blocks interest
 *         distribution; TaskTPInjection acts as fallback).
 */
contract TaskBitProInterestAndDistribute is ITask {
  error InvalidAddress();

  IMocV1Interest public immutable mocV1;
  IBufferCoinbase public immutable bufferCoinbase;
  IMocLendingManager public immutable lendingManager;
  address public immutable tpToken;

  constructor(address mocV1_, address bufferCoinbase_, address lendingManager_, address tpToken_) {
    if (
      mocV1_ == address(0) ||
      bufferCoinbase_ == address(0) ||
      lendingManager_ == address(0) ||
      tpToken_ == address(0)
    ) revert InvalidAddress();
    mocV1 = IMocV1Interest(mocV1_);
    bufferCoinbase = IBufferCoinbase(bufferCoinbase_);
    lendingManager = IMocLendingManager(lendingManager_);
    tpToken = tpToken_;
  }

  /// @inheritdoc ITask
  function checkTask() external view returns (bool) {
    IMocV1Interest moc = mocV1;
    if (moc.paused()) return false;
    return moc.isBitProInterestEnabled();
  }

  /// @inheritdoc ITask
  function runTask() external {
    mocV1.payBitProHoldersInterestPayment();

    IBufferCoinbase buffer = bufferCoinbase;
    if (buffer.isLiquidable()) {
      buffer.liquidate();
    }

    uint256 numOutputs = buffer.getNumOutputs();
    for (uint256 i = 0; i < numOutputs; ++i) {
      if (buffer.isFlushable(i)) {
        buffer.flush(i);
      }
    }

    // Best-effort TP injection in the same tx; if it fails, TaskTPInjection retries later.
    // solhint-disable-next-line no-empty-blocks
    try lendingManager.triggerTPInjection(tpToken) {} catch {}
  }
}
