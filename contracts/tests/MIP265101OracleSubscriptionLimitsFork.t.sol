// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { Test } from "forge-std/Test.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { MIP265101OracleSubscriptionLimits, IOracleSubscriptionUpgradeDelegator } from "../changers/mip26_5101/MIP265101OracleSubscriptionLimits.sol";
import { OracleTestHelper, IOracleCheats } from "./helpers/OracleTestHelper.sol";
import { IChangeContract } from "../interfaces/IChangeContract.sol";
import { IGovernor } from "../interfaces/IGovernor.sol";

interface IOracleManagerProbe {
  function governor() external view returns (address);
  function getStakingContract() external view returns (address);
  function getCoinPairCount() external view returns (uint256);
  function getCoinPairAtIndex(uint256 index) external view returns (bytes32);
  function getContractAddress(bytes32 pair) external view returns (address);
  function getRegisteredOraclesLen() external view returns (uint256);
  function getRegisteredOracleAtIndex(
    uint256 idx
  ) external view returns (address ownerAddr, address oracleAddr, string memory url);
  function getStake(address ownerAddr) external view returns (uint256);
  function getOracleOwner(address oracleAddr) external view returns (address);
  function getMinCPSubscriptionStake() external view returns (uint256);
  function getMaxEligibleOracles() external view returns (uint256);
  function getEligibleOraclesLen() external view returns (uint256);
  function getEligibleOracles() external view returns (address[] memory);
  function isEligibleOracle(address ownerAddr) external view returns (bool);
  function getMinEligibleOracleStake() external view returns (uint256);
  function REGISTRATION_GRACE_PERIOD() external view returns (uint256);
  function MAX_ORACLE_ADDRESS_CHANGES() external view returns (uint256);
  function ORACLE_ADDRESS_CHANGE_WINDOW() external view returns (uint256);
  function getOracleAddressChangeInfo(
    address ownerAddr
  ) external view returns (uint256 windowStart, uint256 count);
  function setMinCPSubscriptionStake(uint256 minCPSubscriptionStake) external;
  function setMaxEligibleOracles(uint256 maxEligibleOracles) external;
  function setEligibleOracles(address[] calldata oracles) external;
}

interface IStakingProbe {
  function getMocToken() external view returns (address);
  function deposit(uint256 mocs) external;
  function withdraw(uint256 mocs) external;
  function registerOracle(address oracleAddr, string calldata url) external;
  function setOracleAddress(address oracleAddr) external;
  function subscribeToCoinPair(bytes32 coinPair) external;
  function unSubscribeFromCoinPair(bytes32 coinPair) external;
}

interface ICoinPairProbe {
  function governor() external view returns (address);
  function getCoinPair() external view returns (bytes32);
  function getOracleManager() external view returns (address);
  function getToken() external view returns (address);
  function getRegistry() external view returns (address);
  function getPriceInfo() external view returns (uint256, bool, uint256);
  function getValidPricePeriodInBlocks() external view returns (uint256);
  function getEmergencyPublishingPeriodInBlocks() external view returns (uint256);
  function maxOraclesPerRound() external view returns (uint256);
  function roundLockPeriodSecs() external view returns (uint256);
  function getMaxSubscribedOraclesPerRound() external view returns (uint256);
  function getMaxMissedSigRounds() external view returns (uint256);
  function getMinOraclesPerRound() external view returns (uint256);
  function getSubscribedOraclesLen() external view returns (uint256);
  function getSubscribedOracleAtIndex(uint256 idx) external view returns (address);
  function isSubscribed(address ownerAddr) external view returns (bool);
  function isOracleInCurrentRound(address ownerAddr) external view returns (bool);
  function getRoundInfo()
    external
    view
    returns (uint256, uint256, uint256, uint256, address[] memory, address[] memory);
  function MIN_JOIN_LOCK_BLOCKS() external view returns (uint256);
  function switchRound() external;
  function setMaxSubscribedOraclesPerRound(uint256 maxSubscribedOraclesPerRound) external;
  function setMaxOraclesPerRound(uint256 maxOraclesPerRound) external;
  function setMinOraclesPerRound(uint256 minOraclesPerRound) external;
  function getEmergencyPublishWhitelistLen() external view returns (uint256);
  function getEmergencyPublishWhitelistAtIndex(uint256 idx) external view returns (address);
  function isEmergencyPublishWhitelisted(address account) external view returns (bool);
  function emergencyPublish(uint256 price) external;
  function publishPrice(
    uint256 version,
    bytes32 pair,
    uint256 price,
    address votedOracle,
    uint256 publicationBlock,
    uint8[] calldata v,
    bytes32[] calldata r,
    bytes32[] calldata s
  ) external;
  function publishPriceWithExpiration(
    uint256 version,
    bytes32 pair,
    uint256 price,
    address votedOracle,
    uint256 publicationBlock,
    uint256 expiration,
    uint8[] calldata v,
    bytes32[] calldata r,
    bytes32[] calldata s
  ) external;
}

interface ITasksRunnerProbe {
  function governor() external view returns (address);
  function getName() external view returns (bytes32);
  function getOracleManager() external view returns (address);
  function getToken() external view returns (address);
  function getRegistry() external view returns (address);
  function getLastPublicationBlock() external view returns (uint256);
  function maxOraclesPerRound() external view returns (uint256);
  function roundLockPeriodSecs() external view returns (uint256);
  function getMaxSubscribedOraclesPerRound() external view returns (uint256);
  function getMaxMissedSigRounds() external view returns (uint256);
  function getMinOraclesPerRound() external view returns (uint256);
  function maxTasksPerBatch() external view returns (uint256);
  function lastTaskIndex() external view returns (uint256);
  function sharesCapMultiplier() external view returns (uint256);
  function tokenToCoinbasePriceProvider() external view returns (address);
  function baseFeeProvider() external view returns (address);
  function getTaskCount() external view returns (uint256);
  function getTasks() external view returns (address[] memory);
  function getSubscribedOraclesLen() external view returns (uint256);
  function getSubscribedOracleAtIndex(uint256 idx) external view returns (address);
  function isSubscribed(address ownerAddr) external view returns (bool);
  function getRoundInfo()
    external
    view
    returns (uint256, uint256, uint256, uint256, address[] memory, address[] memory);
  function runTasks(
    uint256 version,
    bytes32 name,
    uint256 tasksFlags,
    address votedOracle,
    uint256 publicationBlock,
    uint8[] calldata v,
    bytes32[] calldata r,
    bytes32[] calldata s
  ) external;
  function MIN_JOIN_LOCK_BLOCKS() external view returns (uint256);
  function switchRound() external;
  function setMaxSubscribedOraclesPerRound(uint256 maxSubscribedOraclesPerRound) external;
  function setMaxOraclesPerRound(uint256 maxOraclesPerRound) external;
}

interface IGovernorOwnerProbe {
  function owner() external view returns (address);
}

/**
 * @notice Fork tests verifying MIP265101OracleSubscriptionLimits against real RSK mainnet proxies and governance:
 *         - Storage-slot preservation across all 4 proxy upgrades
 *         - Normal V3/V4 price publications on BTC/USD & RIF/USD and TasksRunner execution
 *         - New global eligibleOracles competition, 1-day grace period, re-entry, and governance guards
 */
contract MIP265101OracleSubscriptionLimitsForkTest is Test, OracleTestHelper {
  event OracleAutoUnsubscribed(
    address oracleOwnerAddr,
    bytes32 coinPair,
    uint256 roundNumber,
    uint256 missedSignatureRounds
  );

  // EIP-1967 and legacy zos-lib implementation slots
  bytes32 internal constant EIP1967_IMPL_SLOT =
    bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1);
  bytes32 internal constant LEGACY_IMPL_SLOT = keccak256("org.zeppelinos.proxy.implementation");

  address internal oracleManagerProxy;
  address internal btcUsdCoinPair;
  address internal rifUsdCoinPair;
  address internal tasksRunner;
  IOracleSubscriptionUpgradeDelegator internal upgradeDelegator;
  IGovernor internal governor;

  uint256 internal minCPSubscriptionStake;
  uint256 internal maxEligibleOracles;
  uint256 internal maxSubscribedOraclesPerRound;
  uint256 internal maxMissedSigRounds;
  address internal emergencyPriceFeeder;

  address internal newOracleManagerImpl;
  address internal newCoinPairPriceImpl;
  address internal newTasksRunnerImpl;
  MIP265101OracleSubscriptionLimits internal changer;

  function setUp() public {
    vm.createSelectFork(vm.envOr("RSK_MAINNET_RPC_URL", string("https://public-node.rsk.co")));

    string memory params = vm.readFile("./ignition/modules/MIP26-5101/parameters/rskMainnet.json");
    oracleManagerProxy = vm.parseJsonAddress(params, ".MIP265101Module.oracleManagerProxy");
    btcUsdCoinPair = vm.parseJsonAddress(params, ".MIP265101Module.btcUsdCoinPair");
    rifUsdCoinPair = vm.parseJsonAddress(params, ".MIP265101Module.rifUsdCoinPair");
    tasksRunner = vm.parseJsonAddress(params, ".MIP265101Module.tasksRunner");
    upgradeDelegator = IOracleSubscriptionUpgradeDelegator(
      vm.parseJsonAddress(params, ".MIP265101Module.upgradeDelegatorOracle")
    );

    minCPSubscriptionStake = vm.parseUint(
      vm.parseJsonString(params, ".MIP265101Module.minCPSubscriptionStake")
    );
    maxEligibleOracles = vm.parseJsonUint(params, ".MIP265101Module.maxEligibleOracles");
    maxSubscribedOraclesPerRound = vm.parseJsonUint(
      params,
      ".MIP265101Module.maxSubscribedOraclesPerRound"
    );
    maxMissedSigRounds = vm.parseJsonUint(params, ".MIP265101Module.maxMissedSigRounds");
    emergencyPriceFeeder = vm.parseJsonAddress(params, ".MIP265101Module.emergencyPriceFeeder");

    governor = IGovernor(IOracleManagerProbe(oracleManagerProxy).governor());

    newOracleManagerImpl = _deployArtifact("DeployableOracleManager");
    newCoinPairPriceImpl = _deployArtifact("CoinPairPrice");
    newTasksRunnerImpl = _deployArtifact("TasksRunner");

    changer = _deployChanger();
  }

  struct UpgradeSnapshots {
    bytes32 omBefore;
    bytes32 btcBefore;
    bytes32 rifBefore;
    bytes32 tasksBefore;
    uint256 btcMinOraclesBefore;
    uint256 rifMinOraclesBefore;
    address[] btcSubsBefore;
    address[] rifSubsBefore;
    address[] tasksSubsBefore;
  }

  /// @notice Verifies upgrades preserve every pre-upgrade storage getter across all 4 proxies
  ///         and apply only the intended configuration updates.
  function test_upgradePreservesAllStorageSlotsAndAppliesLimits() public {
    UpgradeSnapshots memory snap = UpgradeSnapshots({
      omBefore: _snapshotOracleManager(),
      btcBefore: _snapshotCoinPair(btcUsdCoinPair),
      rifBefore: _snapshotCoinPair(rifUsdCoinPair),
      tasksBefore: _snapshotTasksRunner(),
      btcMinOraclesBefore: ICoinPairProbe(btcUsdCoinPair).getMinOraclesPerRound(),
      rifMinOraclesBefore: ICoinPairProbe(rifUsdCoinPair).getMinOraclesPerRound(),
      btcSubsBefore: _getSubscribers(btcUsdCoinPair),
      rifSubsBefore: _getSubscribers(rifUsdCoinPair),
      tasksSubsBefore: _getSubscribers(tasksRunner)
    });

    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getEmergencyPublishWhitelistLen(),
      1,
      "BTC/USD should have 1 emergency publisher pre-upgrade"
    );
    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getEmergencyPublishWhitelistAtIndex(0),
      emergencyPriceFeeder,
      "BTC/USD pre-upgrade emergency publisher mismatch"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getEmergencyPublishWhitelistLen(),
      1,
      "RIF/USD should have 1 emergency publisher pre-upgrade"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getEmergencyPublishWhitelistAtIndex(0),
      emergencyPriceFeeder,
      "RIF/USD pre-upgrade emergency publisher mismatch"
    );

    _executeChanger();

    // 1. Verify implementations were upgraded.
    assertEq(_implementationOf(oracleManagerProxy), newOracleManagerImpl, "OracleManager impl");
    assertEq(_implementationOf(btcUsdCoinPair), newCoinPairPriceImpl, "BTC/USD impl");
    assertEq(_implementationOf(rifUsdCoinPair), newCoinPairPriceImpl, "RIF/USD impl");
    assertEq(_implementationOf(tasksRunner), newTasksRunnerImpl, "TasksRunner impl");

    // 2. Verify zero storage corruption across all 4 proxies (excluding intentionally pruned invalid subscribers).
    assertEq(_snapshotOracleManager(), snap.omBefore, "OracleManager storage mutated");
    assertEq(_snapshotCoinPair(btcUsdCoinPair), snap.btcBefore, "BTC/USD storage mutated");
    assertEq(_snapshotCoinPair(rifUsdCoinPair), snap.rifBefore, "RIF/USD storage mutated");
    assertEq(_snapshotTasksRunner(), snap.tasksBefore, "TasksRunner storage mutated");

    // Verify only ineligible or under-staked pre-existing subscribers were pruned; all valid ones remain.
    _assertSubscriberPruningIntegrity(btcUsdCoinPair, snap.btcSubsBefore);
    _assertSubscriberPruningIntegrity(rifUsdCoinPair, snap.rifSubsBefore);
    _assertSubscriberPruningIntegrity(tasksRunner, snap.tasksSubsBefore);

    // 3. Verify intended configuration updates on OracleManager and descending stake order.
    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    address[] memory storedInitial = changer.getInitialEligibleOracles();
    address[] memory computedInitial = changer.computeInitialEligibleOracles();
    assertGt(storedInitial.length, 0, "auto-populated initialEligibleOracles empty");
    assertEq(storedInitial.length, computedInitial.length, "computed vs stored len mismatch");
    assertEq(om.getMinCPSubscriptionStake(), minCPSubscriptionStake, "minCPSubscriptionStake");
    assertEq(om.getMaxEligibleOracles(), maxEligibleOracles, "maxEligibleOracles");
    assertEq(om.getEligibleOraclesLen(), storedInitial.length, "eligibleOracles len");
    for (uint256 i = 0; i < storedInitial.length; i++) {
      assertEq(storedInitial[i], computedInitial[i], "computed vs stored entry mismatch");
      assertTrue(om.isEligibleOracle(storedInitial[i]), "initial eligible missing");
      if (i > 0) {
        assertGe(
          om.getStake(storedInitial[i - 1]),
          om.getStake(storedInitial[i]),
          "initialEligibleOracles must be sorted descending by stake"
        );
      }
    }

    // 4. Verify intended configuration updates on CoinPairs and TasksRunner.
    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getMaxSubscribedOraclesPerRound(),
      maxSubscribedOraclesPerRound,
      "BTC/USD maxSubscribedOraclesPerRound"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getMaxSubscribedOraclesPerRound(),
      maxSubscribedOraclesPerRound,
      "RIF/USD maxSubscribedOraclesPerRound"
    );

    // 5. Verify the emergency price feeder was dewhitelisted on both CoinPairs.
    assertFalse(
      ICoinPairProbe(btcUsdCoinPair).isEmergencyPublishWhitelisted(emergencyPriceFeeder),
      "BTC/USD emergencyPriceFeeder should be dewhitelisted"
    );
    assertFalse(
      ICoinPairProbe(rifUsdCoinPair).isEmergencyPublishWhitelisted(emergencyPriceFeeder),
      "RIF/USD emergencyPriceFeeder should be dewhitelisted"
    );
    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getEmergencyPublishWhitelistLen(),
      0,
      "BTC/USD emergency whitelist should be empty"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getEmergencyPublishWhitelistLen(),
      0,
      "RIF/USD emergency whitelist should be empty"
    );
    vm.prank(emergencyPriceFeeder);
    vm.expectRevert("Address is not whitelisted");
    ICoinPairProbe(btcUsdCoinPair).emergencyPublish(100_000 ether);
    vm.prank(emergencyPriceFeeder);
    vm.expectRevert("Address is not whitelisted");
    ICoinPairProbe(rifUsdCoinPair).emergencyPublish(1 ether);
    assertEq(
      ITasksRunnerProbe(tasksRunner).getMaxSubscribedOraclesPerRound(),
      maxSubscribedOraclesPerRound,
      "TasksRunner maxSubscribedOraclesPerRound"
    );
    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getMaxMissedSigRounds(),
      maxMissedSigRounds,
      "BTC/USD maxMissedSigRounds"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getMaxMissedSigRounds(),
      maxMissedSigRounds,
      "RIF/USD maxMissedSigRounds"
    );
    assertEq(
      ITasksRunnerProbe(tasksRunner).getMaxMissedSigRounds(),
      maxMissedSigRounds,
      "TasksRunner maxMissedSigRounds"
    );
    assertEq(
      ICoinPairProbe(btcUsdCoinPair).getMinOraclesPerRound(),
      snap.btcMinOraclesBefore,
      "BTC/USD local minOraclesPerRound"
    );
    assertEq(
      ICoinPairProbe(rifUsdCoinPair).getMinOraclesPerRound(),
      snap.rifMinOraclesBefore,
      "RIF/USD local minOraclesPerRound"
    );

    // 5. Verify governance protection on all new setters.
    vm.expectRevert("not_authorized_changer");
    om.setMinCPSubscriptionStake(1 ether);

    vm.expectRevert("not_authorized_changer");
    om.setMaxEligibleOracles(5);

    vm.expectRevert("not_authorized_changer");
    om.setEligibleOracles(storedInitial);

    vm.expectRevert("not_authorized_changer");
    ICoinPairProbe(btcUsdCoinPair).setMaxSubscribedOraclesPerRound(5);

    vm.expectRevert("not_authorized_changer");
    ICoinPairProbe(btcUsdCoinPair).setMaxOraclesPerRound(5);

    vm.expectRevert("not_authorized_changer");
    ICoinPairProbe(btcUsdCoinPair).setMinOraclesPerRound(5);

    vm.expectRevert("not_authorized_changer");
    ITasksRunnerProbe(tasksRunner).setMaxSubscribedOraclesPerRound(5);
  }

  /// @notice Verifies V3 and V4 price publications on BTC/USD and RIF/USD (including consecutive
  ///         publications exercising the _recordSignerActivity optimization and fail-fast checks)
  ///         as well as TasksRunner.runTasks after the upgrade.
  function test_pricePublicationsAndTasksRunnerWorkPostUpgrade() public {
    _executeChanger();

    // V4 publication + second consecutive V4 publication (exercises _recordSignerActivity no-op path)
    _publishSignedCoinPairPrice(btcUsdCoinPair, true, false);
    vm.roll(block.number + 1);
    _publishSignedCoinPairPrice(btcUsdCoinPair, true, false);

    // V4 expired signature rejected
    _publishSignedCoinPairPrice(btcUsdCoinPair, true, true);

    // Legacy V3 publication still works on BTC/USD
    vm.roll(block.number + 1);
    _publishSignedCoinPairPrice(btcUsdCoinPair, false, false);

    // V4 + V3 publications on RIF/USD
    _publishSignedCoinPairPrice(rifUsdCoinPair, true, false);
    vm.roll(block.number + 1);
    _publishSignedCoinPairPrice(rifUsdCoinPair, false, false);

    // TasksRunner execution works with real selected mainnet oracles
    vm.roll(block.number + 1);
    _executeSignedTasksRunner();
  }

  /// @notice Verifies the new global eligibleOracles competition, getMinEligibleOracleStake,
  ///         1-day grace period for idle unsubscribed oracles, eviction while in an active round,
  ///         and re-entry via Staking.registerOracle on the real mainnet fork.
  function test_eligibleOraclesCompetitionGracePeriodAndReentry() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());
    IERC20 mocToken = IERC20(staking.getMocToken());

    // Fill any remaining free slots in eligibleOracles up to maxEligibleOracles with funded test oracles
    uint256 currentEligible = om.getEligibleOraclesLen();
    uint256 minStakeBefore = om.getMinEligibleOracleStake();
    uint256 fillStake = minStakeBefore > minCPSubscriptionStake
      ? minStakeBefore + 100 ether
      : minCPSubscriptionStake + 100 ether;

    address idleOracle = address(0);
    for (uint256 i = currentEligible; i < maxEligibleOracles; i++) {
      address owner = vm.addr(0xA100 + i);
      address signer = vm.addr(0xB100 + i);
      _fundAndDeposit(mocToken, staking, owner, fillStake + i * 1 ether);
      vm.prank(owner);
      staking.registerOracle(signer, "fill.io");
      if (idleOracle == address(0)) {
        idleOracle = owner;
      }
    }
    assertEq(om.getEligibleOraclesLen(), maxEligibleOracles, "eligibleOracles should be full");

    // Verify getMinEligibleOracleStake() matches the actual minimum stake across eligibleOracles
    (address lowestOwner, uint256 lowestStake) = _findLowestEligible(om);
    assertEq(om.getMinEligibleOracleStake(), lowestStake, "getMinEligibleOracleStake mismatch");

    // A newcomer with stake <= lowestStake cannot displace while everyone is subscribed or in grace period
    address lowChallenger = vm.addr(0xC001);
    address lowChallengerSigner = vm.addr(0xD001);
    _fundAndDeposit(mocToken, staking, lowChallenger, lowestStake);
    vm.prank(lowChallenger);
    vm.expectRevert("Not enough stake to register");
    staking.registerOracle(lowChallengerSigner, "low.io");

    // A higher-stake challenger displaces the lowest eligible oracle (even if lowest is in an active round)
    address highChallenger = vm.addr(0xC002);
    address highChallengerSigner = vm.addr(0xD002);
    _fundAndDeposit(mocToken, staking, highChallenger, lowestStake + 1_000 ether);
    vm.prank(highChallenger);
    staking.registerOracle(highChallengerSigner, "high.io");

    assertFalse(om.isEligibleOracle(lowestOwner), "lowest should be evicted from eligibleOracles");
    assertTrue(om.isEligibleOracle(highChallenger), "high challenger should be eligible");
    assertEq(om.getEligibleOraclesLen(), maxEligibleOracles, "eligible count stays at cap");
    assertFalse(
      ICoinPairProbe(btcUsdCoinPair).isSubscribed(lowestOwner),
      "evicted oracle must be unsubscribed from BTC/USD"
    );

    // Evicted oracle cannot re-subscribe while not eligible
    bytes32 btcPair = ICoinPairProbe(btcUsdCoinPair).getCoinPair();
    vm.prank(lowestOwner);
    vm.expectRevert("Oracle not eligible");
    staking.subscribeToCoinPair(btcPair);

    // Evicted oracle can re-enter eligibleOracles by topping up stake and calling registerOracle
    (, uint256 newLowestStake) = _findLowestEligible(om);
    uint256 lowestCurrentStake = om.getStake(lowestOwner);
    if (lowestCurrentStake <= newLowestStake) {
      _fundAndDeposit(
        mocToken,
        staking,
        lowestOwner,
        newLowestStake - lowestCurrentStake + 500 ether
      );
    }
    address lowestSigner = vm.addr(0xD099);
    vm.prank(lowestOwner);
    staking.registerOracle(lowestSigner, "lowest-reentered.io");
    assertTrue(om.isEligibleOracle(lowestOwner), "evicted oracle should re-enter eligibleOracles");

    // 1-day grace period: after 1 day elapses, an idle unsubscribed oracle (highChallenger)
    // can be displaced by a newcomer with only minCPSubscriptionStake (even if < highChallenger's stake)
    uint256 gracePeriod = om.REGISTRATION_GRACE_PERIOD();
    assertEq(gracePeriod, 1 days, "grace period must be 1 day");
    vm.warp(block.timestamp + gracePeriod);

    address minStakeNewcomer = vm.addr(0xC003);
    address minStakeNewcomerSigner = vm.addr(0xD003);
    // Deposit slightly above minCPSubscriptionStake so Supporters share rounding stays >= minimum
    // while still strictly below the lowest eligible oracle's stake.
    _fundAndDeposit(mocToken, staking, minStakeNewcomer, minCPSubscriptionStake + 1 ether);
    assertGe(om.getStake(minStakeNewcomer), minCPSubscriptionStake, "newcomer below min stake");
    assertLt(
      om.getStake(minStakeNewcomer),
      om.getMinEligibleOracleStake(),
      "newcomer should be below lowest eligible stake"
    );
    vm.prank(minStakeNewcomer);
    staking.registerOracle(minStakeNewcomerSigner, "min-newcomer.io");

    assertTrue(
      om.isEligibleOracle(minStakeNewcomer),
      "min-stake newcomer should displace idle oracle"
    );
    assertEq(om.getEligibleOraclesLen(), maxEligibleOracles, "eligible count stays at cap");
  }

  /// @notice Verifies that an oracle evicted from eligibleOracles while in an active round still
  ///         publishes, earns points, receives its MOC rewards on switchRound(), and exits the next
  ///         round cleanly across BTC/USD, RIF/USD, and TasksRunner.
  function test_switchRoundDistributesRewardsToEvictedOracleAndClosesCleanly() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());
    IERC20 mocToken = IERC20(staking.getMocToken());
    ICoinPairProbe btc = ICoinPairProbe(btcUsdCoinPair);

    // Pick the lowest-staked oracle currently selected in BTC/USD's active round
    (, , , , address[] memory activeBtcOwners, ) = btc.getRoundInfo();
    address targetOwner;
    uint256 targetStake = type(uint256).max;
    for (uint256 i = 0; i < activeBtcOwners.length; i++) {
      uint256 s = om.getStake(activeBtcOwners[i]);
      if (s < targetStake) {
        targetStake = s;
        targetOwner = activeBtcOwners[i];
      }
    }
    assertTrue(targetOwner != address(0), "no active BTC/USD oracle");

    // Ensure every other eligible oracle has strictly higher stake than targetOwner
    address[] memory currentEligible = om.getEligibleOracles();
    for (uint256 i = 0; i < currentEligible.length; i++) {
      address other = currentEligible[i];
      if (other != targetOwner) {
        uint256 s = om.getStake(other);
        if (s <= targetStake) {
          _fundAndDeposit(mocToken, staking, other, targetStake - s + 100 ether);
        }
      }
    }

    // Fill eligibleOracles up to cap with high-stake oracles so targetOwner is the lowest eligible
    (, uint256 highestEligibleStake) = _findHighestEligible(om);
    uint256 fillBase = highestEligibleStake + 10_000 ether;
    for (uint256 i = om.getEligibleOraclesLen(); i < maxEligibleOracles; i++) {
      address owner = vm.addr(0xE100 + i);
      address signer = vm.addr(0xF100 + i);
      _fundAndDeposit(mocToken, staking, owner, fillBase + i * 1 ether);
      vm.prank(owner);
      staking.registerOracle(signer, "high-fill.io");
    }

    // Evict targetOwner while it is active in BTC/USD's current round
    address challenger = vm.addr(0xE999);
    address challengerSigner = vm.addr(0xF999);
    _fundAndDeposit(mocToken, staking, challenger, targetStake + 5_000 ether);
    vm.prank(challenger);
    staking.registerOracle(challengerSigner, "evictor.io");

    address evictedOwner = targetOwner;
    assertFalse(om.isEligibleOracle(evictedOwner), "victim should be evicted");
    assertFalse(btc.isSubscribed(evictedOwner), "victim should be unsubscribed from BTC/USD");
    assertTrue(btc.isOracleInCurrentRound(evictedOwner), "victim should still be in active round");

    // Ensure BTC/USD has MOC rewards to distribute and publish a price with evictedOwner as publisher
    if (mocToken.balanceOf(btcUsdCoinPair) == 0) {
      deal(address(mocToken), btcUsdCoinPair, 100 ether);
    }
    _publishSignedCoinPairPriceWithPublisher(btcUsdCoinPair, evictedOwner);

    uint256 evictedBalanceBefore = mocToken.balanceOf(evictedOwner);
    (uint256 btcRoundBefore, , uint256 btcLockTs, , , ) = btc.getRoundInfo();
    (uint256 rifRoundBefore, , uint256 rifLockTs, , , ) = ICoinPairProbe(rifUsdCoinPair)
      .getRoundInfo();
    (uint256 trRoundBefore, , uint256 trLockTs, , , ) = ITasksRunnerProbe(tasksRunner)
      .getRoundInfo();

    uint256 maxLockTs = btcLockTs;
    if (rifLockTs > maxLockTs) maxLockTs = rifLockTs;
    if (trLockTs > maxLockTs) maxLockTs = trLockTs;
    vm.warp(maxLockTs + 1);

    btc.switchRound();
    ICoinPairProbe(rifUsdCoinPair).switchRound();
    ITasksRunnerProbe(tasksRunner).switchRound();

    (uint256 btcRoundAfter, , , , , ) = btc.getRoundInfo();
    (uint256 rifRoundAfter, , , , , ) = ICoinPairProbe(rifUsdCoinPair).getRoundInfo();
    (uint256 trRoundAfter, , , , , ) = ITasksRunnerProbe(tasksRunner).getRoundInfo();

    assertEq(btcRoundAfter, btcRoundBefore + 1, "BTC/USD round did not increment");
    assertEq(rifRoundAfter, rifRoundBefore + 1, "RIF/USD round did not increment");
    assertEq(trRoundAfter, trRoundBefore + 1, "TasksRunner round did not increment");
    assertFalse(
      btc.isOracleInCurrentRound(evictedOwner),
      "evicted oracle must not be selected in next round"
    );
    assertGt(
      mocToken.balanceOf(evictedOwner),
      evictedBalanceBefore,
      "evicted oracle must receive MOC rewards from closing round"
    );
  }

  /// @notice Verifies the join-lock withdrawal protection included in @moc/oracles#v3.0.30 on the
  ///         real mainnet fork: a mid-round joiner cannot withdraw below minCPSubscriptionStake
  ///         until MIN_JOIN_LOCK_BLOCKS elapse.
  function test_joinLockBlocksImmediateWithdrawBelowMinStakeOnMainnetFork() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());
    IERC20 mocToken = IERC20(staking.getMocToken());
    ICoinPairProbe cp = ICoinPairProbe(rifUsdCoinPair);
    bytes32 rifPair = cp.getCoinPair();

    // Ensure there is a free slot in the active round and no unselected subscriber waiting
    (, , , , address[] memory owners, ) = cp.getRoundInfo();
    if (owners.length >= cp.maxOraclesPerRound()) {
      uint256 subLen = cp.getSubscribedOraclesLen();
      for (uint256 i = subLen; i > 0; i--) {
        address sub = cp.getSubscribedOracleAtIndex(i - 1);
        if (!cp.isOracleInCurrentRound(sub)) {
          vm.prank(sub);
          staking.unSubscribeFromCoinPair(rifPair);
        }
      }
      // Withdraw stake of one round-start oracle (joinedAtBlock == 0) to open a slot mid-round
      address leavingOwner = owners[0];
      uint256 leavingStake = om.getStake(leavingOwner);
      vm.prank(leavingOwner);
      staking.withdraw(leavingStake);
    }

    // Register and subscribe a new oracle so it enters the active round mid-round
    address joiner = vm.addr(0xAB01);
    address joinerSigner = vm.addr(0xCD01);
    uint256 joinStake = minCPSubscriptionStake + 500 ether;
    _fundAndDeposit(mocToken, staking, joiner, joinStake);
    vm.prank(joiner);
    staking.registerOracle(joinerSigner, "joiner.io");
    vm.prank(joiner);
    staking.subscribeToCoinPair(rifPair);

    assertTrue(cp.isOracleInCurrentRound(joiner), "joiner should enter active round mid-round");

    // Immediate withdrawal below minCPSubscriptionStake must revert due to join-lock
    uint256 joinerActualStake = om.getStake(joiner);
    vm.prank(joiner);
    vm.expectRevert("Cannot leave current round before join lock expires");
    staking.withdraw(joinerActualStake);

    // Once MIN_JOIN_LOCK_BLOCKS elapse, withdrawal succeeds
    vm.roll(block.number + cp.MIN_JOIN_LOCK_BLOCKS());
    vm.prank(joiner);
    staking.withdraw(joinerActualStake);

    assertFalse(cp.isOracleInCurrentRound(joiner), "joiner should leave round after withdraw");
    assertFalse(cp.isSubscribed(joiner), "joiner should be unsubscribed after withdraw");
  }

  /// @notice Verifies OracleManager v3.1.2 oracle address rotation rate limit (max 3 changes per
  ///         30-day window) and zero-address guard on mainnet fork after upgrade.
  function test_oracleAddressChangeLimitOnMainnetFork() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());

    assertEq(om.MAX_ORACLE_ADDRESS_CHANGES(), 3, "MAX_ORACLE_ADDRESS_CHANGES mismatch");
    assertEq(om.ORACLE_ADDRESS_CHANGE_WINDOW(), 30 days, "ORACLE_ADDRESS_CHANGE_WINDOW mismatch");

    address[] memory eligible = om.getEligibleOracles();
    require(eligible.length > 0, "expected eligible oracles");
    address owner = eligible[0];

    // Zero address must be rejected without consuming a change slot
    vm.prank(owner);
    vm.expectRevert("Oracle address cannot be 0x0");
    staking.setOracleAddress(address(0));

    (, uint256 countBefore) = om.getOracleAddressChangeInfo(owner);
    assertEq(countBefore, 0, "failed zero-address call should not consume window");

    // 3 address rotations within 30 days succeed
    for (uint256 i = 1; i <= 3; i++) {
      address newSigner = vm.addr(0xEE00 + i);
      vm.prank(owner);
      staking.setOracleAddress(newSigner);
      assertEq(om.getOracleOwner(newSigner), owner, "rotated oracle owner mismatch");
    }

    (uint256 windowStart, uint256 countAfter3) = om.getOracleAddressChangeInfo(owner);
    assertGt(windowStart, 0, "windowStart should be recorded");
    assertEq(countAfter3, 3, "count should be 3 after 3 rotations");

    // 4th rotation inside the same 30-day window reverts
    vm.prank(owner);
    vm.expectRevert("Oracle address change limit reached");
    staking.setOracleAddress(vm.addr(0xEE04));

    // After 30 days, the window resets and rotation succeeds again
    vm.warp(windowStart + 30 days);
    address postWindowSigner = vm.addr(0xEE05);
    vm.prank(owner);
    staking.setOracleAddress(postWindowSigner);
    assertEq(om.getOracleOwner(postWindowSigner), owner, "post-window rotation owner mismatch");

    (, uint256 countAfterReset) = om.getOracleAddressChangeInfo(owner);
    assertEq(countAfterReset, 1, "count should reset to 1 in new window");
  }

  /// @notice Verifies the new per-feed maxSubscribedOraclesPerRound (12) cap on BTC/USD:
  ///         a lower-stake eligible oracle cannot enter when full, while a higher-stake eligible
  ///         oracle displaces the lowest-staked subscriber.
  function test_coinPairMaxSubscribedOraclesReplacementOnMainnetFork() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());
    IERC20 mocToken = IERC20(staking.getMocToken());
    ICoinPairProbe btc = ICoinPairProbe(btcUsdCoinPair);
    bytes32 btcPair = btc.getCoinPair();

    uint256 maxSubs = btc.getMaxSubscribedOraclesPerRound();
    assertEq(maxSubs, maxSubscribedOraclesPerRound, "BTC/USD maxSubscribed mismatch");

    // Ensure eligibleOracles has enough oracles to fill BTC/USD to maxSubs + 1 extra challenger
    uint256 neededEligible = maxSubs + 1;
    require(neededEligible <= maxEligibleOracles, "maxEligibleOracles must exceed maxSubs");

    for (uint256 i = om.getEligibleOraclesLen(); i < neededEligible; i++) {
      address owner = vm.addr(0x7100 + i);
      address signer = vm.addr(0x8100 + i);
      _fundAndDeposit(mocToken, staking, owner, minCPSubscriptionStake + (i + 1) * 100 ether);
      vm.prank(owner);
      staking.registerOracle(signer, "sub-fill.io");
    }

    // Subscribe eligible oracles to BTC/USD until full (12), keeping one unsubscribed challenger
    address[] memory eligible = om.getEligibleOracles();
    address challenger = address(0);
    for (uint256 i = 0; i < eligible.length; i++) {
      if (btc.isSubscribed(eligible[i])) continue;
      if (btc.getSubscribedOraclesLen() < maxSubs) {
        if (om.getStake(eligible[i]) < minCPSubscriptionStake) {
          _fundAndDeposit(
            mocToken,
            staking,
            eligible[i],
            minCPSubscriptionStake - om.getStake(eligible[i]) + 100 ether
          );
        }
        vm.prank(eligible[i]);
        staking.subscribeToCoinPair(btcPair);
      } else if (challenger == address(0)) {
        challenger = eligible[i];
      }
    }

    assertEq(btc.getSubscribedOraclesLen(), maxSubs, "BTC/USD should be at maxSubs");
    assertTrue(challenger != address(0), "need an unsubscribed eligible challenger");

    // Find lowest-staked subscriber on BTC/USD
    (address lowestSub, uint256 lowestSubStake) = _findLowestSubscriber(btc, om);

    // Ensure challenger has stake >= minCPSubscriptionStake and > lowestSubStake -> displaces lowestSub
    uint256 challengerStake = om.getStake(challenger);
    if (challengerStake <= lowestSubStake) {
      _fundAndDeposit(mocToken, staking, challenger, lowestSubStake - challengerStake + 500 ether);
    }

    vm.prank(challenger);
    staking.subscribeToCoinPair(btcPair);

    assertTrue(btc.isSubscribed(challenger), "higher-stake challenger should be subscribed");
    assertFalse(btc.isSubscribed(lowestSub), "lowest-staked subscriber should be displaced");
    assertEq(btc.getSubscribedOraclesLen(), maxSubs, "subscribed count stays at maxSubs");

    // A displaced eligible oracle with stake <= new lowest cannot re-subscribe
    (, uint256 newLowestSubStake) = _findLowestSubscriber(btc, om);
    if (
      om.getStake(lowestSub) <= newLowestSubStake &&
      om.getStake(lowestSub) >= minCPSubscriptionStake
    ) {
      vm.prank(lowestSub);
      vm.expectRevert("Not enough stake to add");
      staking.subscribeToCoinPair(btcPair);
    }
  }

  /// @notice Verifies front-running and pre-execution state-drift protection:
  ///         1. A low-stake front-runner who registers and subscribes right before execute() is
  ///            automatically unsubscribed from all 3 feeds and excluded from eligibleOracles.
  ///         2. An initialEligibleOracle that withdraws below minCPSubscriptionStake before
  ///            execute() does not brick the proposal and is gracefully excluded/unsubscribed.
  function test_frontRunAndPreExecutionDriftProtection() public {
    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    IStakingProbe staking = IStakingProbe(om.getStakingContract());
    IERC20 mocToken = IERC20(staking.getMocToken());

    bytes32 btcPair = ICoinPairProbe(btcUsdCoinPair).getCoinPair();
    bytes32 rifPair = ICoinPairProbe(rifUsdCoinPair).getCoinPair();
    bytes32 trPair = ITasksRunnerProbe(tasksRunner).getName();

    // 1. Deploy a changer that raises minCPSubscriptionStake above the live mainnet value
    uint256 oldMinStake = om.getMinCPSubscriptionStake();
    minCPSubscriptionStake = oldMinStake * 2;
    MIP265101OracleSubscriptionLimits strictChanger = _deployChanger();

    // 2. Front-runner registers with OLD stake (< raisedMinStake) and subscribes to all 3 feeds
    //    right before execute()
    address frontRunner = vm.addr(0xBAD1);
    address frontRunnerSigner = vm.addr(0xBAD2);
    _fundAndDeposit(mocToken, staking, frontRunner, oldMinStake + 10 ether);
    vm.startPrank(frontRunner);
    staking.registerOracle(frontRunnerSigner, "frontrunner.io");
    staking.subscribeToCoinPair(btcPair);
    staking.subscribeToCoinPair(rifPair);
    staking.subscribeToCoinPair(trPair);
    vm.stopPrank();

    assertTrue(ICoinPairProbe(btcUsdCoinPair).isSubscribed(frontRunner), "frontRunner subscribed");

    // 3. A legitimate high-stake oracle joins before execute(): computeInitialEligibleOracles()
    //    previews it (while excluding frontRunner) and permissionless refreshInitialEligibleOracles()
    //    updates the stored list.
    address highStakeJoiner = vm.addr(0x600D);
    address highStakeJoinerSigner = vm.addr(0x600E);
    _fundAndDeposit(mocToken, staking, highStakeJoiner, minCPSubscriptionStake + 10_000 ether);
    vm.startPrank(highStakeJoiner);
    staking.registerOracle(highStakeJoinerSigner, "legit-joiner.io");
    staking.subscribeToCoinPair(btcPair);
    vm.stopPrank();

    address[] memory previewed = strictChanger.computeInitialEligibleOracles();
    assertTrue(
      _containsAddress(previewed, highStakeJoiner),
      "preview must include highStakeJoiner"
    );
    assertFalse(_containsAddress(previewed, frontRunner), "preview must exclude frontRunner");

    // Permissionless refresh called by an unrelated account updates stored initialEligibleOracles
    vm.prank(vm.addr(0x9999));
    strictChanger.refreshInitialEligibleOracles();
    address[] memory refreshed = strictChanger.getInitialEligibleOracles();
    assertTrue(
      _containsAddress(refreshed, highStakeJoiner),
      "refreshed list must include highStakeJoiner"
    );
    assertFalse(
      _containsAddress(refreshed, frontRunner),
      "refreshed list must exclude frontRunner"
    );

    // 4. An oracle already in refreshed initialEligibleOracles withdraws all stake right before execute()
    address withdrawingOracle = refreshed[0] == highStakeJoiner ? refreshed[1] : refreshed[0];
    uint256 withdrawingStake = om.getStake(withdrawingOracle);
    vm.prank(withdrawingOracle);
    staking.withdraw(withdrawingStake);

    // 5. Execute changer: must NOT revert, must include highStakeJoiner, and must prune both
    //    frontRunner and withdrawingOracle
    address govOwner = IGovernorOwnerProbe(address(governor)).owner();
    vm.prank(govOwner);
    governor.executeChange(IChangeContract(address(strictChanger)));

    assertTrue(om.isEligibleOracle(highStakeJoiner), "highStakeJoiner must be eligible");
    assertFalse(om.isEligibleOracle(frontRunner), "frontRunner must not be eligible");
    assertFalse(
      ICoinPairProbe(btcUsdCoinPair).isSubscribed(frontRunner),
      "frontRunner must be unsubscribed from BTC/USD"
    );
    assertFalse(
      ICoinPairProbe(rifUsdCoinPair).isSubscribed(frontRunner),
      "frontRunner must be unsubscribed from RIF/USD"
    );
    assertFalse(
      ITasksRunnerProbe(tasksRunner).isSubscribed(frontRunner),
      "frontRunner must be unsubscribed from TasksRunner"
    );

    assertFalse(
      om.isEligibleOracle(withdrawingOracle),
      "under-staked initial oracle must be excluded from eligibleOracles"
    );
  }

  /// @notice Verifies that after maxMissedSigRounds (3) consecutive rounds without signing on
  ///         BTC/USD, an inactive selected oracle is automatically unsubscribed and emits
  ///         OracleAutoUnsubscribed while active signers remain subscribed.
  function test_autoUnsubscribeInactiveOracleOnCoinPairAfterMaxMissedRounds() public {
    _executeChanger();

    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    ICoinPairProbe btc = ICoinPairProbe(btcUsdCoinPair);
    bytes32 btcPair = btc.getCoinPair();

    uint256 maxMissed = btc.getMaxMissedSigRounds();
    assertEq(maxMissed, maxMissedSigRounds, "BTC/USD maxMissedSigRounds mismatch");
    assertGt(maxMissed, 0, "maxMissedSigRounds must be enabled");
    assertGt(
      btc.getSubscribedOraclesLen(),
      btc.getMinOraclesPerRound() + 1,
      "not enough subscribers for auto-unsubscribe"
    );

    // Publish once with ALL selected oracles so every oracle has missedSignatureRounds == 0
    // going into the next clean round, regardless of live mainnet round state.
    _publishSignedCoinPairPriceExcluding(btcUsdCoinPair, address(0));
    (, , uint256 initLockTs, , , ) = btc.getRoundInfo();
    vm.warp(initLockTs + 1);
    btc.switchRound();

    (, , , , address[] memory owners, ) = btc.getRoundInfo();
    assertGt(owners.length, 2, "need at least 3 selected oracles");
    address inactiveOwner = owners[owners.length - 1];
    address activeOwner = owners[0];
    assertTrue(btc.isSubscribed(inactiveOwner), "inactiveOwner should start subscribed");

    for (uint256 r = 1; r <= maxMissed; r++) {
      // Every selected oracle EXCEPT inactiveOwner signs in this round.
      vm.roll(block.number + 1);
      _publishSignedCoinPairPriceExcluding(btcUsdCoinPair, inactiveOwner);

      (uint256 closingRound, , uint256 lockTs, , , ) = btc.getRoundInfo();
      vm.warp(lockTs + 1);

      if (r == maxMissed) {
        vm.expectEmit(true, true, true, true, btcUsdCoinPair);
        emit OracleAutoUnsubscribed(inactiveOwner, btcPair, closingRound, maxMissed);
      }
      btc.switchRound();

      if (r < maxMissed) {
        assertTrue(
          btc.isSubscribed(inactiveOwner),
          "inactiveOwner should remain subscribed before reaching maxMissedSigRounds"
        );
        assertTrue(
          btc.isOracleInCurrentRound(inactiveOwner),
          "inactiveOwner should still be selected before reaching maxMissedSigRounds"
        );
      }
    }

    assertFalse(
      btc.isSubscribed(inactiveOwner),
      "inactiveOwner must be auto-unsubscribed after maxMissedSigRounds"
    );
    assertFalse(
      btc.isOracleInCurrentRound(inactiveOwner),
      "auto-unsubscribed oracle must not be selected in next round"
    );
    assertTrue(btc.isSubscribed(activeOwner), "active signer must remain subscribed");
    assertTrue(
      om.isEligibleOracle(inactiveOwner),
      "auto-unsubscribe from feed must not remove global eligibility"
    );
  }

  function _deployChanger() internal returns (MIP265101OracleSubscriptionLimits) {
    return
      new MIP265101OracleSubscriptionLimits(
        oracleManagerProxy,
        btcUsdCoinPair,
        rifUsdCoinPair,
        tasksRunner,
        upgradeDelegator,
        newOracleManagerImpl,
        newCoinPairPriceImpl,
        newTasksRunnerImpl,
        minCPSubscriptionStake,
        maxEligibleOracles,
        maxSubscribedOraclesPerRound,
        maxMissedSigRounds,
        emergencyPriceFeeder
      );
  }

  function _containsAddress(address[] memory arr, address target) internal pure returns (bool) {
    for (uint256 i = 0; i < arr.length; i++) {
      if (arr[i] == target) return true;
    }
    return false;
  }

  function _executeChanger() internal {
    address govOwner = IGovernorOwnerProbe(address(governor)).owner();
    vm.prank(govOwner);
    governor.executeChange(IChangeContract(address(changer)));
  }

  function _snapshotOracleManager() internal view returns (bytes32 h) {
    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    uint256 cpCount = om.getCoinPairCount();
    uint256 regLen = om.getRegisteredOraclesLen();
    h = keccak256(abi.encode(om.governor(), om.getStakingContract(), cpCount, regLen));
    for (uint256 i = 0; i < cpCount; i++) {
      bytes32 pair = om.getCoinPairAtIndex(i);
      h = keccak256(abi.encode(h, pair, om.getContractAddress(pair)));
    }
    for (uint256 i = 0; i < regLen; i++) {
      (address owner, address oracle, string memory url) = om.getRegisteredOracleAtIndex(i);
      h = keccak256(abi.encode(h, owner, oracle, url));
    }
  }

  function _snapshotCoinPair(address proxy) internal view returns (bytes32 h) {
    ICoinPairProbe cp = ICoinPairProbe(proxy);
    h = keccak256(
      abi.encode(
        cp.governor(),
        cp.getCoinPair(),
        cp.getOracleManager(),
        cp.getToken(),
        cp.getRegistry()
      )
    );
    (uint256 price, bool valid, uint256 pubBlock) = cp.getPriceInfo();
    h = keccak256(
      abi.encode(
        h,
        price,
        valid,
        pubBlock,
        cp.getValidPricePeriodInBlocks(),
        cp.getEmergencyPublishingPeriodInBlocks()
      )
    );
    h = keccak256(abi.encode(h, cp.maxOraclesPerRound(), cp.roundLockPeriodSecs()));
    (
      uint256 round,
      uint256 startBlock,
      uint256 lockTs,
      uint256 totalPoints,
      address[] memory owners,
      address[] memory oracles
    ) = cp.getRoundInfo();
    h = keccak256(abi.encode(h, round, startBlock, lockTs, totalPoints, owners, oracles));
  }

  function _snapshotTasksRunner() internal view returns (bytes32 h) {
    ITasksRunnerProbe tr = ITasksRunnerProbe(tasksRunner);
    h = keccak256(
      abi.encode(
        tr.governor(),
        tr.getName(),
        tr.getOracleManager(),
        tr.getToken(),
        tr.getRegistry(),
        tr.getLastPublicationBlock()
      )
    );
    h = keccak256(
      abi.encode(h, tr.maxOraclesPerRound(), tr.roundLockPeriodSecs(), tr.getMinOraclesPerRound())
    );
    h = keccak256(
      abi.encode(
        h,
        tr.maxTasksPerBatch(),
        tr.lastTaskIndex(),
        tr.sharesCapMultiplier(),
        tr.tokenToCoinbasePriceProvider(),
        tr.baseFeeProvider(),
        tr.getTaskCount(),
        tr.getTasks()
      )
    );
    (
      uint256 round,
      uint256 startBlock,
      uint256 lockTs,
      uint256 totalPoints,
      address[] memory owners,
      address[] memory oracles
    ) = tr.getRoundInfo();
    h = keccak256(abi.encode(h, round, startBlock, lockTs, totalPoints, owners, oracles));
  }

  function _getSubscribers(address feed) internal view returns (address[] memory subs) {
    ICoinPairProbe cp = ICoinPairProbe(feed);
    uint256 len = cp.getSubscribedOraclesLen();
    subs = new address[](len);
    for (uint256 i = 0; i < len; i++) {
      subs[i] = cp.getSubscribedOracleAtIndex(i);
    }
  }

  function _assertSubscriberPruningIntegrity(
    address feed,
    address[] memory subsBefore
  ) internal view {
    IOracleManagerProbe om = IOracleManagerProbe(oracleManagerProxy);
    ICoinPairProbe cp = ICoinPairProbe(feed);
    for (uint256 i = 0; i < subsBefore.length; i++) {
      address owner = subsBefore[i];
      bool shouldRemain = om.isEligibleOracle(owner) &&
        om.getStake(owner) >= minCPSubscriptionStake;
      assertEq(cp.isSubscribed(owner), shouldRemain, "unexpected subscriber state post-upgrade");
    }
  }

  function _publishSignedCoinPairPrice(address proxy, bool withExpiration, bool expired) internal {
    ICoinPairProbe pair = ICoinPairProbe(proxy);
    IOracleManagerProbe manager = IOracleManagerProbe(pair.getOracleManager());
    IStakingProbe staking = IStakingProbe(manager.getStakingContract());
    (, , , , address[] memory owners, ) = pair.getRoundInfo();
    assertGt(owners.length, 0, "no selected owners");
    uint256 majority = owners.length / 2 + 1;
    uint256[] memory keys = new uint256[](majority);
    address[] memory signers = new address[](majority);
    for (uint256 i = 0; i < majority; i++) {
      keys[i] = uint256(uint160(proxy)) + i + 1;
      signers[i] = vm.addr(keys[i]);
      if (manager.getOracleOwner(signers[i]) != owners[i]) {
        vm.prank(owners[i]);
        staking.setOracleAddress(signers[i]);
      }
    }
    (uint256 previousPrice, , uint256 publicationBlock) = pair.getPriceInfo();
    bytes32 coinPair = pair.getCoinPair();
    uint256 price = previousPrice + 123456;
    uint256 expiration = vm.getBlockTimestamp() + 5 minutes;
    bytes32 digest = withExpiration
      ? keccak256(
        abi.encodePacked(
          "\x19Ethereum Signed Message:\n180",
          uint256(4),
          coinPair,
          price,
          signers[0],
          publicationBlock,
          expiration
        )
      )
      : _buildDigest(3, coinPair, price, signers[0], publicationBlock);
    (uint8[] memory v, bytes32[] memory r, bytes32[] memory sigS) = _buildSortedSignatures(
      IOracleCheats(address(vm)),
      keys,
      signers,
      digest
    );
    if (expired) vm.warp(expiration + 1);
    vm.prank(signers[0]);
    if (expired) vm.expectRevert("Signature expired");
    if (withExpiration) {
      pair.publishPriceWithExpiration(
        4,
        coinPair,
        price,
        signers[0],
        publicationBlock,
        expiration,
        v,
        r,
        sigS
      );
    } else {
      pair.publishPrice(3, coinPair, price, signers[0], publicationBlock, v, r, sigS);
    }
    (uint256 publishedPrice, , uint256 publishedBlock) = pair.getPriceInfo();
    assertEq(publishedPrice, expired ? previousPrice : price, "price mismatch");
    assertEq(publishedBlock, expired ? publicationBlock : block.number, "pubBlock mismatch");
  }

  function _executeSignedTasksRunner() internal {
    ITasksRunnerProbe tr = ITasksRunnerProbe(tasksRunner);
    IOracleManagerProbe manager = IOracleManagerProbe(tr.getOracleManager());
    IStakingProbe staking = IStakingProbe(manager.getStakingContract());
    (, , , , address[] memory owners, ) = tr.getRoundInfo();
    assertGt(owners.length, 0, "no selected TasksRunner owners");
    uint256 majority = owners.length / 2 + 1;
    uint256[] memory keys = new uint256[](majority);
    address[] memory signers = new address[](majority);
    for (uint256 i = 0; i < majority; i++) {
      keys[i] = uint256(uint160(tasksRunner)) + i + 1;
      signers[i] = vm.addr(keys[i]);
      if (manager.getOracleOwner(signers[i]) != owners[i]) {
        vm.prank(owners[i]);
        staking.setOracleAddress(signers[i]);
      }
    }
    uint256 pubBlock = tr.getLastPublicationBlock();
    bytes32 name = tr.getName();
    uint256 flags = 0;
    bytes32 digest = _buildDigest(3, name, flags, signers[0], pubBlock);
    (uint8[] memory v, bytes32[] memory r, bytes32[] memory sigS) = _buildSortedSignatures(
      IOracleCheats(address(vm)),
      keys,
      signers,
      digest
    );
    vm.prank(signers[0]);
    tr.runTasks(3, name, flags, signers[0], pubBlock, v, r, sigS);
    assertEq(tr.getLastPublicationBlock(), block.number, "TasksRunner pubBlock not updated");
  }

  function _fundAndDeposit(
    IERC20 mocToken,
    IStakingProbe staking,
    address owner,
    uint256 amount
  ) internal {
    deal(address(mocToken), owner, amount);
    vm.startPrank(owner);
    mocToken.approve(address(staking), amount);
    staking.deposit(amount);
    vm.stopPrank();
  }

  function _findLowestEligible(
    IOracleManagerProbe om
  ) internal view returns (address lowestOwner, uint256 lowestStake) {
    address[] memory eligible = om.getEligibleOracles();
    lowestStake = type(uint256).max;
    for (uint256 i = 0; i < eligible.length; i++) {
      uint256 s = om.getStake(eligible[i]);
      if (s < lowestStake) {
        lowestStake = s;
        lowestOwner = eligible[i];
      }
    }
  }

  function _findHighestEligible(
    IOracleManagerProbe om
  ) internal view returns (address highestOwner, uint256 highestStake) {
    address[] memory eligible = om.getEligibleOracles();
    for (uint256 i = 0; i < eligible.length; i++) {
      uint256 s = om.getStake(eligible[i]);
      if (s > highestStake) {
        highestStake = s;
        highestOwner = eligible[i];
      }
    }
  }

  function _findLowestSubscriber(
    ICoinPairProbe cp,
    IOracleManagerProbe om
  ) internal view returns (address lowestOwner, uint256 lowestStake) {
    uint256 len = cp.getSubscribedOraclesLen();
    lowestStake = type(uint256).max;
    for (uint256 i = 0; i < len; i++) {
      address sub = cp.getSubscribedOracleAtIndex(i);
      uint256 s = om.getStake(sub);
      if (s < lowestStake) {
        lowestStake = s;
        lowestOwner = sub;
      }
    }
  }

  function _publishSignedCoinPairPriceWithPublisher(
    address proxy,
    address publisherOwner
  ) internal {
    ICoinPairProbe pair = ICoinPairProbe(proxy);
    IOracleManagerProbe manager = IOracleManagerProbe(pair.getOracleManager());
    IStakingProbe staking = IStakingProbe(manager.getStakingContract());
    (, , , , address[] memory owners, ) = pair.getRoundInfo();
    uint256 majority = owners.length / 2 + 1;

    address[] memory chosenOwners = new address[](majority);
    chosenOwners[0] = publisherOwner;
    uint256 filled = 1;
    for (uint256 i = 0; i < owners.length && filled < majority; i++) {
      if (owners[i] != publisherOwner) {
        chosenOwners[filled] = owners[i];
        filled++;
      }
    }

    uint256[] memory keys = new uint256[](majority);
    address[] memory signers = new address[](majority);
    for (uint256 i = 0; i < majority; i++) {
      keys[i] = uint256(uint160(proxy)) + 1000 + i;
      signers[i] = vm.addr(keys[i]);
      if (manager.getOracleOwner(signers[i]) != chosenOwners[i]) {
        vm.prank(chosenOwners[i]);
        staking.setOracleAddress(signers[i]);
      }
    }

    (uint256 previousPrice, , uint256 publicationBlock) = pair.getPriceInfo();
    bytes32 coinPair = pair.getCoinPair();
    uint256 price = previousPrice + 555555;
    bytes32 digest = _buildDigest(3, coinPair, price, signers[0], publicationBlock);
    (uint8[] memory v, bytes32[] memory r, bytes32[] memory sigS) = _buildSortedSignatures(
      IOracleCheats(address(vm)),
      keys,
      signers,
      digest
    );
    vm.prank(signers[0]);
    pair.publishPrice(3, coinPair, price, signers[0], publicationBlock, v, r, sigS);
  }

  function _publishSignedCoinPairPriceExcluding(address proxy, address excludedOwner) internal {
    ICoinPairProbe pair = ICoinPairProbe(proxy);
    IOracleManagerProbe manager = IOracleManagerProbe(pair.getOracleManager());
    IStakingProbe staking = IStakingProbe(manager.getStakingContract());
    (, , , , address[] memory owners, ) = pair.getRoundInfo();

    uint256 signerCount = 0;
    for (uint256 i = 0; i < owners.length; i++) {
      if (owners[i] != excludedOwner) signerCount++;
    }
    require(signerCount > owners.length / 2, "not enough remaining signers for majority");

    uint256[] memory keys = new uint256[](signerCount);
    address[] memory signers = new address[](signerCount);
    uint256 idx = 0;
    for (uint256 i = 0; i < owners.length; i++) {
      if (owners[i] == excludedOwner) continue;
      keys[idx] = uint256(uint160(owners[i]));
      signers[idx] = vm.addr(keys[idx]);
      if (manager.getOracleOwner(signers[idx]) != owners[i]) {
        vm.prank(owners[i]);
        staking.setOracleAddress(signers[idx]);
      }
      idx++;
    }

    (uint256 previousPrice, , uint256 publicationBlock) = pair.getPriceInfo();
    bytes32 coinPair = pair.getCoinPair();
    uint256 price = previousPrice + 111111;
    bytes32 digest = _buildDigest(3, coinPair, price, signers[0], publicationBlock);
    (uint8[] memory v, bytes32[] memory r, bytes32[] memory sigS) = _buildSortedSignatures(
      IOracleCheats(address(vm)),
      keys,
      signers,
      digest
    );
    vm.prank(signers[0]);
    pair.publishPrice(3, coinPair, price, signers[0], publicationBlock, v, r, sigS);
  }

  function _implementationOf(address proxy) internal view returns (address impl) {
    impl = address(uint160(uint256(vm.load(proxy, EIP1967_IMPL_SLOT))));
    if (impl == address(0)) {
      impl = address(uint160(uint256(vm.load(proxy, LEGACY_IMPL_SLOT))));
    }
  }

  function _deployArtifact(string memory artifactName) internal returns (address deployed) {
    bytes memory creationCode = vm.getCode(artifactName);
    assembly ("memory-safe") {
      deployed := create(0, add(creationCode, 0x20), mload(creationCode))
    }
    require(deployed != address(0), "Artifact deployment failed");
  }
}
