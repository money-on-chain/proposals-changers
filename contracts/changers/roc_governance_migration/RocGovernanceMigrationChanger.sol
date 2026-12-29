// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { IChangeContract } from "../../interfaces/IChangeContract.sol";
import { IGovernor } from "../../interfaces/IGovernor.sol";

interface IGoverned {
  function governor() external view returns (address);
}

struct BucketParams {
  address acCoinbasePriceProvider;
  address rebalanceExecFeeRecipient;
  uint256 rtcThrld;
  uint256 microLiquidationThrld;
  uint256 penaltyRate;
}

interface IMocMultiCollateralGuard is IGoverned {
  function getBucketAmount() external view returns (uint256);
  function buckets(uint256 index) external view returns (IMocBucket);
  function acCoinbasePriceProvider(address bucket) external view returns (address);
  function rebalanceExecFeeRecipient(address bucket) external view returns (address);
  function rtcThrld(address bucket) external view returns (uint256);
  function microLiquidationThrld(address bucket) external view returns (uint256);
  function penaltyRate(address bucket) external view returns (uint256);
  function setCoinbaseExecFeeRecipient(address payable recipient) external;
  function setPriceUpdatesFeeRecipient(address recipient) external;
  function editBucket(address bucket, BucketParams calldata params) external;
}

interface IMocBucket is IGoverned {
  function mocQueue() external view returns (IGoverned);
  function tcToken() external view returns (IGoverned);
  function tpTokens(uint256 index) external view returns (IGoverned);
  function getTpAmount() external view returns (uint256);
  function mocVendors() external view returns (IGoverned);
  function tcInterestRate() external view returns (uint256);
  function tcInterestPaymentTimeSpan() external view returns (uint256);
  function setMocFeeFlowAddress(address mocFeeFlowAddress) external;
  function setTCInterestParams(
    address tcInterestCollectorAddress,
    uint256 tcInterestRate,
    uint256 tcInterestPaymentTimeSpan
  ) external;
}

// solhint-disable-next-line no-empty-blocks
interface IRifPro is IGoverned, IERC20 {}

interface IModernGovernorChanger {
  function changeGovernor(IGovernor newGovernor) external;
}

interface IOwnableView {
  function owner() external view returns (address);
}

interface ICoiner {
  function setMintDistribution(
    address destination,
    address secondaryDestination,
    uint256 secondaryPercent
  ) external;
}

interface IMoCInrate {
  function setCommissionsAddress(address payable newCommissionsAddress) external;
  function setBitProInterestAddress(address payable newBitProInterestAddress) external;
}

interface ITasksRunner {
  function removeTask(address task) external;
  function addTask(address task) external;
}

interface ILegacyBuffer {
  function getNumOutputs() external view returns (uint256);
  function getOutput(uint256 index) external view returns (address, uint256, uint256, uint256);
  function setThreshold(uint256 threshold) external;
  function removeOutput(uint256 index) external;
  function addOutput(address payable output, uint256 split, uint256 threshold) external;
}

interface ILegacyReverseAuction {
  function setOrderThreshold(uint256 orderThreshold) external;
}

interface IMocFeeDistributor is IGoverned {
  function sourceInboxes(bytes32 sourceId) external view returns (address);
  function getConfiguredSourcesLength() external view returns (uint256);
}

interface ICoinPairPriceWhitelist {
  function addPricePeekWhitelist(address account) external;
}

/**
 * @title RocGovernanceMigrationChanger
 * @notice Atomically migrates RoC governance to the new ROC Governor, transfers RIFPRO to the
 *         configured recipient, redirects MoC and RoC fee sources to their pre-configured
 *         MocFeeDistributor inboxes, resets legacy Buffer/ReverseAuction thresholds to zero for
 *         draining, and updates TasksRunner tasks.
 */
contract RocGovernanceMigrationChanger is IChangeContract {
  using SafeERC20 for IERC20;

  /* solhint-disable immutable-vars-naming */

  bytes32 public constant SOURCE_COINER = keccak256("COINER");
  bytes32 public constant SOURCE_MOC_V1_FEES = keccak256("MOC_V1_FEES");
  bytes32 public constant SOURCE_MOC_V1_WEEKLY = keccak256("MOC_V1_WEEKLY");
  bytes32 public constant SOURCE_RSK_LABS = keccak256("RSK_LABS");

  bytes32 public constant SOURCE_RIF_BUCKET_FEES = keccak256("RIF_BUCKET_FEES");
  bytes32 public constant SOURCE_RIF_BUCKET_WEEKLY = keccak256("RIF_BUCKET_WEEKLY");
  bytes32 public constant SOURCE_RIF_REBALANCE = keccak256("RIF_REBALANCE");
  bytes32 public constant SOURCE_DOC_BUCKET_FEES = keccak256("DOC_BUCKET_FEES");
  bytes32 public constant SOURCE_DOC_BUCKET_WEEKLY = keccak256("DOC_BUCKET_WEEKLY");
  bytes32 public constant SOURCE_DOC_REBALANCE = keccak256("DOC_REBALANCE");
  bytes32 public constant SOURCE_GUARD_GAS_REFUND = keccak256("GUARD_GAS_REFUND");
  bytes32 public constant SOURCE_GUARD_PRICE_FEES = keccak256("GUARD_PRICE_FEES");

  struct GovernanceMigrationParams {
    IGovernor expectedOldGovernor;
    IGovernor newGovernor;
    address expectedNewGovernorOwner;
    IMocMultiCollateralGuard mocMultiCollateralGuard;
    address rifProSource;
    address rifProRecipient;
    uint256 rifProAmount;
  }

  struct FlowMigrationParams {
    IMocFeeDistributor mocFeeDistributor;
    IMocFeeDistributor rocFeeDistributor;
    ICoiner coiner;
    IMoCInrate mocInrate;
    ITasksRunner tasksRunner;
    ICoinPairPriceWhitelist rifUsdCoinPair;
    address docToRifPriceProvider;
    address coldWallet;
  }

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

  IMocFeeDistributor public immutable mocFeeDistributor;
  IMocFeeDistributor public immutable rocFeeDistributor;
  ICoiner public immutable coiner;
  IMoCInrate public immutable mocInrate;
  ITasksRunner public immutable tasksRunner;
  ICoinPairPriceWhitelist public immutable rifUsdCoinPair;
  address public immutable docToRifPriceProvider;
  address public immutable coldWallet;

  address[] public legacyBuffers;
  address[] public legacyReverseAuctions;
  address[] public deprecatedTasks;
  address[] public newTasks;

  uint256 public constant RIFPRO_LOCK_DURATION = 365 days;

  bool public executed;
  uint256 public rifProUnlockTimestamp;
  bool public rifProWithdrawn;

  error AlreadyExecuted();
  error InvalidConfiguration();
  error InvalidNewGovernorOwner();
  error InvalidTargetGovernor(address target, address actualGovernor);
  error NotExecuted();
  error RifProAlreadyWithdrawn();
  error RifProStillLocked(uint256 unlockTimestamp);
  error ZeroAddress();

  event RifProLocked(
    address indexed rifProRecipient,
    uint256 rifProAmount,
    uint256 unlockTimestamp
  );
  event RifProWithdrawn(address indexed rifProRecipient, uint256 rifProAmount);
  event RocGovernanceMigrated(
    address indexed oldGovernor,
    address indexed newGovernor,
    address indexed rifProRecipient,
    uint256 rifProAmount
  );

  constructor(
    GovernanceMigrationParams memory gov_,
    FlowMigrationParams memory flow_,
    address[] memory legacyBuffers_,
    address[] memory legacyReverseAuctions_,
    address[] memory deprecatedTasks_,
    address[] memory newTasks_
  ) {
    _requireAddress(address(gov_.expectedOldGovernor));
    _requireAddress(address(gov_.newGovernor));
    _requireAddress(gov_.expectedNewGovernorOwner);
    _requireAddress(address(gov_.mocMultiCollateralGuard));
    _requireAddress(gov_.rifProSource);
    _requireAddress(gov_.rifProRecipient);
    if (gov_.rifProAmount == 0) revert InvalidConfiguration();
    if (address(gov_.expectedOldGovernor) == address(gov_.newGovernor)) {
      revert InvalidConfiguration();
    }
    if (gov_.mocMultiCollateralGuard.getBucketAmount() != 2) revert InvalidConfiguration();

    _requireAddress(address(flow_.mocFeeDistributor));
    _requireAddress(address(flow_.rocFeeDistributor));
    if (address(flow_.mocFeeDistributor) == address(flow_.rocFeeDistributor)) {
      revert InvalidConfiguration();
    }
    _requireAddress(address(flow_.coiner));
    _requireAddress(address(flow_.mocInrate));
    _requireAddress(address(flow_.tasksRunner));
    _requireAddress(address(flow_.rifUsdCoinPair));
    _requireAddress(flow_.docToRifPriceProvider);
    _requireAddress(flow_.coldWallet);

    IMocBucket rifBucket_ = gov_.mocMultiCollateralGuard.buckets(0);
    IMocBucket docBucket_ = gov_.mocMultiCollateralGuard.buckets(1);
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

    expectedOldGovernor = gov_.expectedOldGovernor;
    newGovernor = gov_.newGovernor;
    expectedNewGovernorOwner = gov_.expectedNewGovernorOwner;
    mocMultiCollateralGuard = gov_.mocMultiCollateralGuard;
    rifBucket = rifBucket_;
    docBucket = docBucket_;
    rifQueue = rifQueue_;
    docQueue = docQueue_;
    usdRifToken = usdRifToken_;
    docProToken = docProToken_;
    rifProToken = rifProToken_;
    mocVendors = mocVendors_;
    rifProSource = gov_.rifProSource;
    rifProRecipient = gov_.rifProRecipient;
    rifProAmount = gov_.rifProAmount;

    mocFeeDistributor = flow_.mocFeeDistributor;
    rocFeeDistributor = flow_.rocFeeDistributor;
    coiner = flow_.coiner;
    mocInrate = flow_.mocInrate;
    tasksRunner = flow_.tasksRunner;
    rifUsdCoinPair = flow_.rifUsdCoinPair;
    docToRifPriceProvider = flow_.docToRifPriceProvider;
    coldWallet = flow_.coldWallet;

    for (uint256 i = 0; i < legacyBuffers_.length; i++) {
      _requireAddress(legacyBuffers_[i]);
      legacyBuffers.push(legacyBuffers_[i]);
    }
    for (uint256 i = 0; i < legacyReverseAuctions_.length; i++) {
      _requireAddress(legacyReverseAuctions_[i]);
      legacyReverseAuctions.push(legacyReverseAuctions_[i]);
    }
    for (uint256 i = 0; i < deprecatedTasks_.length; i++) {
      _requireAddress(deprecatedTasks_[i]);
      deprecatedTasks.push(deprecatedTasks_[i]);
    }
    for (uint256 i = 0; i < newTasks_.length; i++) {
      _requireAddress(newTasks_[i]);
      newTasks.push(newTasks_[i]);
    }
  }

  function execute() external override {
    if (executed) revert AlreadyExecuted();

    _validatePreconditions();
    executed = true;

    _redirectMocFlowSources();
    _redirectRocFlowSources();
    _retireLegacyFlowAndUpdateTasks();
    _changeGovernors();

    uint256 unlockTimestamp = block.timestamp + RIFPRO_LOCK_DURATION;
    rifProUnlockTimestamp = unlockTimestamp;
    IERC20(address(rifProToken)).safeTransferFrom(rifProSource, address(this), rifProAmount);
    _validatePostconditions();

    emit RifProLocked(rifProRecipient, rifProAmount, unlockTimestamp);
    emit RocGovernanceMigrated(
      address(expectedOldGovernor),
      address(newGovernor),
      rifProRecipient,
      rifProAmount
    );
  }

  function withdrawRifPro() external {
    if (!executed) revert NotExecuted();
    if (rifProWithdrawn) revert RifProAlreadyWithdrawn();
    if (block.timestamp < rifProUnlockTimestamp) {
      revert RifProStillLocked(rifProUnlockTimestamp);
    }

    rifProWithdrawn = true;
    IERC20(address(rifProToken)).safeTransfer(rifProRecipient, rifProAmount);

    emit RifProWithdrawn(rifProRecipient, rifProAmount);
  }

  function _redirectMocFlowSources() private {
    address coinerInbox = _requireInbox(mocFeeDistributor, SOURCE_COINER);
    address mocV1FeesInbox = _requireInbox(mocFeeDistributor, SOURCE_MOC_V1_FEES);
    address mocV1WeeklyInbox = _requireInbox(mocFeeDistributor, SOURCE_MOC_V1_WEEKLY);

    coiner.setMintDistribution(coinerInbox, coldWallet, 0);
    mocInrate.setCommissionsAddress(payable(mocV1FeesInbox));
    mocInrate.setBitProInterestAddress(payable(mocV1WeeklyInbox));
  }

  function _redirectRocFlowSources() private {
    address rifBucketFeesInbox = _requireInbox(rocFeeDistributor, SOURCE_RIF_BUCKET_FEES);
    address rifBucketWeeklyInbox = _requireInbox(rocFeeDistributor, SOURCE_RIF_BUCKET_WEEKLY);
    address rifRebalanceInbox = _requireInbox(rocFeeDistributor, SOURCE_RIF_REBALANCE);
    address docBucketFeesInbox = _requireInbox(rocFeeDistributor, SOURCE_DOC_BUCKET_FEES);
    address docBucketWeeklyInbox = _requireInbox(rocFeeDistributor, SOURCE_DOC_BUCKET_WEEKLY);
    address docRebalanceInbox = _requireInbox(rocFeeDistributor, SOURCE_DOC_REBALANCE);
    address guardGasRefundInbox = _requireInbox(rocFeeDistributor, SOURCE_GUARD_GAS_REFUND);
    address guardPriceFeesInbox = _requireInbox(rocFeeDistributor, SOURCE_GUARD_PRICE_FEES);
    _requireInbox(rocFeeDistributor, SOURCE_RSK_LABS);

    rifBucket.setMocFeeFlowAddress(rifBucketFeesInbox);
    rifBucket.setTCInterestParams(
      rifBucketWeeklyInbox,
      rifBucket.tcInterestRate(),
      rifBucket.tcInterestPaymentTimeSpan()
    );
    _setBucketRebalanceFeeRecipient(address(rifBucket), rifRebalanceInbox);

    docBucket.setMocFeeFlowAddress(docBucketFeesInbox);
    docBucket.setTCInterestParams(
      docBucketWeeklyInbox,
      docBucket.tcInterestRate(),
      docBucket.tcInterestPaymentTimeSpan()
    );
    _setBucketRebalanceFeeRecipient(address(docBucket), docRebalanceInbox);

    mocMultiCollateralGuard.setCoinbaseExecFeeRecipient(payable(guardGasRefundInbox));
    mocMultiCollateralGuard.setPriceUpdatesFeeRecipient(guardPriceFeesInbox);
    rifUsdCoinPair.addPricePeekWhitelist(docToRifPriceProvider);
  }

  function _setBucketRebalanceFeeRecipient(address bucket_, address recipient_) private {
    BucketParams memory params = BucketParams({
      acCoinbasePriceProvider: mocMultiCollateralGuard.acCoinbasePriceProvider(bucket_),
      rebalanceExecFeeRecipient: recipient_,
      rtcThrld: mocMultiCollateralGuard.rtcThrld(bucket_),
      microLiquidationThrld: mocMultiCollateralGuard.microLiquidationThrld(bucket_),
      penaltyRate: mocMultiCollateralGuard.penaltyRate(bucket_)
    });
    mocMultiCollateralGuard.editBucket(bucket_, params);
  }

  function _retireLegacyFlowAndUpdateTasks() private {
    for (uint256 i = 0; i < legacyBuffers.length; i++) {
      _resetBufferThresholds(ILegacyBuffer(legacyBuffers[i]));
    }
    for (uint256 i = 0; i < legacyReverseAuctions.length; i++) {
      ILegacyReverseAuction(legacyReverseAuctions[i]).setOrderThreshold(0);
    }
    for (uint256 i = 0; i < deprecatedTasks.length; i++) {
      tasksRunner.removeTask(deprecatedTasks[i]);
    }
    for (uint256 i = 0; i < newTasks.length; i++) {
      tasksRunner.addTask(newTasks[i]);
    }
  }

  function _resetBufferThresholds(ILegacyBuffer buffer) private {
    buffer.setThreshold(0);
    uint256 count = buffer.getNumOutputs();
    address[] memory recipients = new address[](count);
    uint256[] memory splits = new uint256[](count);
    for (uint256 i = 0; i < count; i++) {
      (recipients[i], splits[i], , ) = buffer.getOutput(i);
    }
    for (uint256 i = count; i > 0; i--) {
      buffer.removeOutput(i - 1);
    }
    for (uint256 i = 0; i < count; i++) {
      buffer.addOutput(payable(recipients[i]), splits[i], 0);
    }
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
    _changeModern(rocFeeDistributor);
  }

  function _validatePreconditions() private view {
    if (IOwnableView(address(newGovernor)).owner() != expectedNewGovernorOwner) {
      revert InvalidNewGovernorOwner();
    }
    if (
      mocFeeDistributor.getConfiguredSourcesLength() != 4 ||
      rocFeeDistributor.getConfiguredSourcesLength() != 11
    ) {
      revert InvalidConfiguration();
    }
    _validateAllRocTargetGovernors(address(expectedOldGovernor));
    _validateTargetGovernor(mocFeeDistributor, address(expectedOldGovernor));
  }

  function _validatePostconditions() private view {
    _validateAllRocTargetGovernors(address(newGovernor));
    _validateTargetGovernor(mocFeeDistributor, address(expectedOldGovernor));
  }

  function _validateAllRocTargetGovernors(address expectedGovernor) private view {
    _validateTargetGovernor(mocMultiCollateralGuard, expectedGovernor);
    _validateTargetGovernor(rifBucket, expectedGovernor);
    _validateTargetGovernor(docBucket, expectedGovernor);
    _validateTargetGovernor(rifQueue, expectedGovernor);
    _validateTargetGovernor(docQueue, expectedGovernor);
    _validateTargetGovernor(usdRifToken, expectedGovernor);
    _validateTargetGovernor(docProToken, expectedGovernor);
    _validateTargetGovernor(rifProToken, expectedGovernor);
    _validateTargetGovernor(mocVendors, expectedGovernor);
    _validateTargetGovernor(rocFeeDistributor, expectedGovernor);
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

  function _requireInbox(
    IMocFeeDistributor distributor,
    bytes32 sourceId
  ) private view returns (address inbox) {
    inbox = distributor.sourceInboxes(sourceId);
    _requireAddress(inbox);
  }

  function _requireAddress(address value) private pure {
    if (value == address(0)) revert ZeroAddress();
  }
}
