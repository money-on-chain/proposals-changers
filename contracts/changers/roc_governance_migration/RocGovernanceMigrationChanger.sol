// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { IChangeContract } from "../../interfaces/IChangeContract.sol";
import { IGovernor } from "../../interfaces/IGovernor.sol";

interface IGoverned {
  function governor() external view returns (address);
}

interface IMocMultiCollateralGuard is IGoverned {
  function getBucketAmount() external view returns (uint256);
  function buckets(uint256 index) external view returns (IMocBucket);
}

interface IMocBucket is IGoverned {
  function mocQueue() external view returns (IGoverned);
  function tcToken() external view returns (IGoverned);
  function tpTokens(uint256 index) external view returns (IGoverned);
  function getTpAmount() external view returns (uint256);
  function mocVendors() external view returns (IGoverned);
}

// solhint-disable-next-line no-empty-blocks
interface IRifPro is IGoverned, IERC20 {}

interface IModernGovernorChanger {
  function changeGovernor(IGovernor newGovernor) external;
}

interface IOwnableView {
  function owner() external view returns (address);
}

/**
 * @title RocGovernanceMigrationChanger
 * @notice Atomically migrates the named RoC contracts to a new Governor and transfers RIFPRO to a configured recipient.
 */
contract RocGovernanceMigrationChanger is IChangeContract {
  using SafeERC20 for IERC20;

  /* solhint-disable immutable-vars-naming */

  IGovernor public immutable expectedOldGovernor;
  IGovernor public immutable newGovernor;
  address public immutable expectedNewGovernorOwner;

  IMocMultiCollateralGuard public immutable mocMultiCollateralGuard;
  IMocBucket public immutable rifBucket;
  IMocBucket public immutable docBucket;
  IGoverned public immutable rifQueue;
  IGoverned public immutable docQueue;
  IGoverned public immutable usdRifToken;
  IGoverned public immutable docProToken;
  IRifPro public immutable rifProToken;
  IGoverned public immutable mocVendors;

  address public immutable rifProSource;
  address public immutable rifProRecipient;
  uint256 public immutable rifProAmount;

  bool public executed;

  error AlreadyExecuted();
  error InvalidConfiguration();
  error InvalidNewGovernorOwner();
  error InvalidTargetGovernor(address target, address actualGovernor);
  error ZeroAddress();

  event RocGovernanceMigrated(
    address indexed oldGovernor,
    address indexed newGovernor,
    address indexed rifProRecipient,
    uint256 rifProAmount
  );

  constructor(
    IGovernor expectedOldGovernor_,
    IGovernor newGovernor_,
    address expectedNewGovernorOwner_,
    IMocMultiCollateralGuard mocMultiCollateralGuard_,
    address rifProSource_,
    address rifProRecipient_,
    uint256 rifProAmount_
  ) {
    _requireAddress(address(expectedOldGovernor_));
    _requireAddress(address(newGovernor_));
    _requireAddress(expectedNewGovernorOwner_);
    _requireAddress(address(mocMultiCollateralGuard_));
    _requireAddress(rifProSource_);
    _requireAddress(rifProRecipient_);
    if (rifProAmount_ == 0) revert InvalidConfiguration();
    if (address(expectedOldGovernor_) == address(newGovernor_)) {
      revert InvalidConfiguration();
    }
    if (mocMultiCollateralGuard_.getBucketAmount() != 2) revert InvalidConfiguration();

    IMocBucket rifBucket_ = mocMultiCollateralGuard_.buckets(0);
    IMocBucket docBucket_ = mocMultiCollateralGuard_.buckets(1);
    _requireAddress(address(rifBucket_));
    _requireAddress(address(docBucket_));
    IRifPro rifProToken_ = IRifPro(address(rifBucket_.tcToken()));
    IGoverned rifQueue_ = rifBucket_.mocQueue();
    IGoverned docQueue_ = docBucket_.mocQueue();
    IGoverned usdRifToken_ = rifBucket_.tpTokens(0);
    IGoverned docProToken_ = docBucket_.tcToken();
    IGoverned mocVendors_ = rifBucket_.mocVendors();
    _requireAddress(address(rifQueue_));
    _requireAddress(address(docQueue_));
    _requireAddress(address(usdRifToken_));
    _requireAddress(address(docProToken_));
    _requireAddress(address(rifProToken_));
    _requireAddress(address(mocVendors_));
    if (rifBucket_.getTpAmount() != 1 || docBucket_.getTpAmount() != 1) {
      revert InvalidConfiguration();
    }
    if (address(docBucket_.tpTokens(0)) != address(usdRifToken_)) revert InvalidConfiguration();
    if (address(mocVendors_) != address(docBucket_.mocVendors())) revert InvalidConfiguration();

    expectedOldGovernor = expectedOldGovernor_;
    newGovernor = newGovernor_;
    expectedNewGovernorOwner = expectedNewGovernorOwner_;
    mocMultiCollateralGuard = mocMultiCollateralGuard_;
    rifBucket = rifBucket_;
    docBucket = docBucket_;
    rifQueue = rifQueue_;
    docQueue = docQueue_;
    usdRifToken = usdRifToken_;
    docProToken = docProToken_;
    rifProToken = rifProToken_;
    mocVendors = mocVendors_;
    rifProSource = rifProSource_;
    rifProRecipient = rifProRecipient_;
    rifProAmount = rifProAmount_;
  }

  function execute() external {
    if (executed) revert AlreadyExecuted();

    _validatePreconditions();
    executed = true;
    _changeGovernors();

    IERC20(address(rifProToken)).safeTransferFrom(rifProSource, rifProRecipient, rifProAmount);
    _validatePostconditions();

    emit RocGovernanceMigrated(
      address(expectedOldGovernor),
      address(newGovernor),
      rifProRecipient,
      rifProAmount
    );
  }

  function _changeGovernors() private {
    _changeModern(mocMultiCollateralGuard);
    _changeModern(rifBucket);
    _changeModern(docBucket);
    _changeModern(rifQueue);
    _changeModern(docQueue);
    _changeModern(usdRifToken);
    _changeModern(docProToken);
    _changeModern(rifProToken);
    _changeModern(mocVendors);
  }

  function _validatePreconditions() private view {
    if (IOwnableView(address(newGovernor)).owner() != expectedNewGovernorOwner) {
      revert InvalidNewGovernorOwner();
    }
    _validateAllTargetGovernors(address(expectedOldGovernor));
  }

  function _validatePostconditions() private view {
    _validateAllTargetGovernors(address(newGovernor));
  }

  function _validateAllTargetGovernors(address expectedGovernor) private view {
    _validateTargetGovernor(mocMultiCollateralGuard, expectedGovernor);
    _validateTargetGovernor(rifBucket, expectedGovernor);
    _validateTargetGovernor(docBucket, expectedGovernor);
    _validateTargetGovernor(rifQueue, expectedGovernor);
    _validateTargetGovernor(docQueue, expectedGovernor);
    _validateTargetGovernor(usdRifToken, expectedGovernor);
    _validateTargetGovernor(docProToken, expectedGovernor);
    _validateTargetGovernor(rifProToken, expectedGovernor);
    _validateTargetGovernor(mocVendors, expectedGovernor);
  }

  function _changeModern(IGoverned target) private {
    IModernGovernorChanger(address(target)).changeGovernor(newGovernor);
  }

  function _validateTargetGovernor(IGoverned target, address expectedGovernor) private view {
    address actualGovernor = target.governor();
    if (actualGovernor != expectedGovernor) {
      revert InvalidTargetGovernor(address(target), actualGovernor);
    }
  }

  function _requireAddress(address value) private pure {
    if (value == address(0)) revert ZeroAddress();
  }
}
