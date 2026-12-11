// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { IChangeContract } from "../../interfaces/IChangeContract.sol";

interface IOracleSubscriptionUpgradeDelegator {
  function upgrade(address proxy, address implementation) external;
}

interface IOracleManagerLimits {
  function isOracleRegistered(address ownerAddr) external view returns (bool);
  function isEligibleOracle(address ownerAddr) external view returns (bool);
  function getStake(address ownerAddr) external view returns (uint256);
  function setMinCPSubscriptionStake(uint256 minCPSubscriptionStake) external;
  function setMaxEligibleOracles(uint256 maxEligibleOracles) external;
  function setEligibleOracles(address[] calldata oracles) external;
  function unSubscribeFromCoinPair(address ownerAddr, bytes32 coinPair) external;
}

interface IRoundManagerLimits {
  function getCoinPair() external view returns (bytes32);
  function getName() external view returns (bytes32);
  function getMinOraclesPerRound() external view returns (uint256);
  function getSubscribedOraclesLen() external view returns (uint256);
  function getSubscribedOracleAtIndex(uint256 idx) external view returns (address);
  function setMinOraclesPerRound(uint256 minOraclesPerRound) external;
  function setMaxSubscribedOraclesPerRound(uint256 maxSubscribedOraclesPerRound) external;
  function setMaxMissedSigRounds(uint256 maxMissedSigRounds) external;
}

/**
 * @title OracleSubscriptionLimits
 * @notice Upgrades OracleManager, BTC/USD CoinPairPrice, RIF/USD CoinPairPrice, and TasksRunner
 *         to enforce global top-N oracle registration, quorum-toggle withdrawal protection,
 *         and governed subscription/round limits.
 */
contract OracleSubscriptionLimits is IChangeContract {
  address public immutable oracleManagerProxy;
  address public immutable btcUsdCoinPair;
  address public immutable rifUsdCoinPair;
  address public immutable tasksRunner;
  IOracleSubscriptionUpgradeDelegator public immutable upgradeDelegator;

  address public immutable newOracleManagerImplementation;
  address public immutable newCoinPairPriceImplementation;
  address public immutable newTasksRunnerImplementation;

  uint256 public immutable minCPSubscriptionStake;
  uint256 public immutable maxEligibleOracles;
  uint256 public immutable maxSubscribedOraclesPerRound;
  uint256 public immutable maxMissedSigRounds;
  address[] public initialEligibleOracles;

  /**
   * @notice Before deploying/executing, verify both:
   *         1. The initial eligible oracles list fits within `maxEligibleOracles_` and includes
   *            all currently active oracles that should remain eligible.
   *         2. No currently subscribed oracle has stake below the new `minCPSubscriptionStake_`
   *            (raising `minCPSubscriptionStake` does not retroactively unsubscribe or exclude
   *            already-subscribed oracles from future rounds).
   * @param oracleManagerProxy_ OracleManager proxy address.
   * @param btcUsdCoinPair_ BTC/USD CoinPairPrice proxy address.
   * @param rifUsdCoinPair_ RIF/USD CoinPairPrice proxy address.
   * @param tasksRunner_ TasksRunner proxy address.
   * @param upgradeDelegator_ UpgradeDelegator authorized to upgrade OMOC proxies.
   * @param newOracleManagerImplementation_ New OracleManager implementation.
   * @param newCoinPairPriceImplementation_ New CoinPairPrice implementation.
   * @param newTasksRunnerImplementation_ New TasksRunner implementation.
   * @param minCPSubscriptionStake_ New global minimum stake required to subscribe.
   * @param maxEligibleOracles_ New global maximum number of eligible oracles (must be > 0).
   * @param maxSubscribedOraclesPerRound_ Max subscribed oracles per round applied to all 3 feeds.
   * @param maxMissedSigRounds_ Max consecutive rounds without valid signatures before auto-unsubscribe (applied to all 3 feeds).
   * @param initialEligibleOracles_ Registered oracle owner addresses to initialize eligibleOracles with.
   */
  constructor(
    address oracleManagerProxy_,
    address btcUsdCoinPair_,
    address rifUsdCoinPair_,
    address tasksRunner_,
    IOracleSubscriptionUpgradeDelegator upgradeDelegator_,
    address newOracleManagerImplementation_,
    address newCoinPairPriceImplementation_,
    address newTasksRunnerImplementation_,
    uint256 minCPSubscriptionStake_,
    uint256 maxEligibleOracles_,
    uint256 maxSubscribedOraclesPerRound_,
    uint256 maxMissedSigRounds_,
    address[] memory initialEligibleOracles_
  ) {
    require(oracleManagerProxy_ != address(0), "Invalid OracleManager");
    require(btcUsdCoinPair_ != address(0), "Invalid BTC/USD coin pair");
    require(rifUsdCoinPair_ != address(0), "Invalid RIF/USD coin pair");
    require(tasksRunner_ != address(0), "Invalid TasksRunner");
    require(btcUsdCoinPair_ != rifUsdCoinPair_, "Duplicate coin pair");
    require(address(upgradeDelegator_) != address(0), "Invalid UpgradeDelegator");
    require(
      newOracleManagerImplementation_.code.length > 0,
      "Invalid OracleManager implementation"
    );
    require(
      newCoinPairPriceImplementation_.code.length > 0,
      "Invalid CoinPairPrice implementation"
    );
    require(newTasksRunnerImplementation_.code.length > 0, "Invalid TasksRunner implementation");
    require(minCPSubscriptionStake_ > 0, "Invalid min subscription stake");
    require(maxEligibleOracles_ > 0, "Invalid max eligible oracles");
    require(maxSubscribedOraclesPerRound_ > 0, "Invalid max subscribed oracles");
    require(
      initialEligibleOracles_.length <= maxEligibleOracles_,
      "Too many initial eligible oracles"
    );

    oracleManagerProxy = oracleManagerProxy_;
    btcUsdCoinPair = btcUsdCoinPair_;
    rifUsdCoinPair = rifUsdCoinPair_;
    tasksRunner = tasksRunner_;
    upgradeDelegator = upgradeDelegator_;

    newOracleManagerImplementation = newOracleManagerImplementation_;
    newCoinPairPriceImplementation = newCoinPairPriceImplementation_;
    newTasksRunnerImplementation = newTasksRunnerImplementation_;

    minCPSubscriptionStake = minCPSubscriptionStake_;
    maxEligibleOracles = maxEligibleOracles_;
    maxSubscribedOraclesPerRound = maxSubscribedOraclesPerRound_;
    maxMissedSigRounds = maxMissedSigRounds_;
    for (uint256 i = 0; i < initialEligibleOracles_.length; i++) {
      require(initialEligibleOracles_[i] != address(0), "Invalid eligible oracle");
      initialEligibleOracles.push(initialEligibleOracles_[i]);
    }
  }

  function execute() external override {
    // 1. Upgrade OMOC proxies to the new implementations.
    upgradeDelegator.upgrade(oracleManagerProxy, newOracleManagerImplementation);
    upgradeDelegator.upgrade(btcUsdCoinPair, newCoinPairPriceImplementation);
    upgradeDelegator.upgrade(rifUsdCoinPair, newCoinPairPriceImplementation);
    upgradeDelegator.upgrade(tasksRunner, newTasksRunnerImplementation);

    // 2. Update global minimum stake, global top-N cap, and initial eligible oracles on OracleManager.
    //    Filter initialEligibleOracles at execution time so an oracle that unregistered or dropped
    //    below minCPSubscriptionStake during voting cannot cause the governance proposal to revert.
    IOracleManagerLimits om = IOracleManagerLimits(oracleManagerProxy);
    om.setMinCPSubscriptionStake(minCPSubscriptionStake);
    om.setMaxEligibleOracles(maxEligibleOracles);
    om.setEligibleOracles(_filterValidInitialEligibleOracles(om));

    // 3. Remove any front-running or under-staked subscribers that entered before execution.
    _pruneInvalidSubscribers(om, btcUsdCoinPair, IRoundManagerLimits(btcUsdCoinPair).getCoinPair());
    _pruneInvalidSubscribers(om, rifUsdCoinPair, IRoundManagerLimits(rifUsdCoinPair).getCoinPair());
    _pruneInvalidSubscribers(om, tasksRunner, IRoundManagerLimits(tasksRunner).getName());

    // 4. Update per-contract max subscribed oracles and max missed signature rounds on all 3 feeds.
    IRoundManagerLimits(btcUsdCoinPair).setMaxSubscribedOraclesPerRound(
      maxSubscribedOraclesPerRound
    );
    IRoundManagerLimits(rifUsdCoinPair).setMaxSubscribedOraclesPerRound(
      maxSubscribedOraclesPerRound
    );
    IRoundManagerLimits(tasksRunner).setMaxSubscribedOraclesPerRound(maxSubscribedOraclesPerRound);
    IRoundManagerLimits(btcUsdCoinPair).setMaxMissedSigRounds(maxMissedSigRounds);
    IRoundManagerLimits(rifUsdCoinPair).setMaxMissedSigRounds(maxMissedSigRounds);
    IRoundManagerLimits(tasksRunner).setMaxMissedSigRounds(maxMissedSigRounds);

    // 5. Cache the current Registry minOraclesPerRound locally on both CoinPairs to avoid
    //    external Registry STATICCALLs on every price publication.
    IRoundManagerLimits(btcUsdCoinPair).setMinOraclesPerRound(
      IRoundManagerLimits(btcUsdCoinPair).getMinOraclesPerRound()
    );
    IRoundManagerLimits(rifUsdCoinPair).setMinOraclesPerRound(
      IRoundManagerLimits(rifUsdCoinPair).getMinOraclesPerRound()
    );
  }

  function _filterValidInitialEligibleOracles(
    IOracleManagerLimits om
  ) internal view returns (address[] memory valid) {
    uint256 len = initialEligibleOracles.length;
    address[] memory tmp = new address[](len);
    uint256 count = 0;
    for (uint256 i = 0; i < len; i++) {
      address owner = initialEligibleOracles[i];
      if (om.isOracleRegistered(owner) && om.getStake(owner) >= minCPSubscriptionStake) {
        tmp[count] = owner;
        count++;
      }
    }
    valid = new address[](count);
    for (uint256 i = 0; i < count; i++) {
      valid[i] = tmp[i];
    }
  }

  function _pruneInvalidSubscribers(
    IOracleManagerLimits om,
    address feed,
    bytes32 pairName
  ) internal {
    uint256 len = IRoundManagerLimits(feed).getSubscribedOraclesLen();
    for (uint256 i = len; i > 0; i--) {
      address owner = IRoundManagerLimits(feed).getSubscribedOracleAtIndex(i - 1);
      if (!om.isEligibleOracle(owner) || om.getStake(owner) < minCPSubscriptionStake) {
        om.unSubscribeFromCoinPair(owner, pairName);
      }
    }
  }
}
