// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { Test } from "forge-std/Test.sol";
import { MocRC20 } from "@moc/main/contracts/tokens/MocRC20.sol";
import { MocFeeDistributor } from "@moc/flow-v31/contracts/feeDistributor/MocFeeDistributor.sol";
import { TaskIngestSources } from "@moc/oracles/contracts/tasks/mocFlow/feeDistributor/TaskIngestSources.sol";
import { TaskExecuteSwap } from "@moc/oracles/contracts/tasks/mocFlow/feeDistributor/TaskExecuteSwap.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { RocGovernanceMigrationChanger, IGoverned, IMocMultiCollateralGuard, IOwnableView, ICoiner, IMoCInrate, ITasksRunner, IMocFeeDistributor, ICoinPairPriceWhitelist, ILegacyBuffer, ILegacyReverseAuction } from "../changers/roc_governance_migration/RocGovernanceMigrationChanger.sol";
import { IChangeContract } from "../interfaces/IChangeContract.sol";
import { IGovernor } from "../interfaces/IGovernor.sol";

interface IMocVendorsMaxMarkup {
  function maxMarkup() external view returns (uint256);
  function setMaxMarkup(uint256 maxMarkup) external;
}

interface ITasksRunnerProbe {
  function containsTask(address task) external view returns (bool);
}

interface IPriceProviderSimple {
  function peek() external view returns (bytes32, bool);
}

/// @notice Minimal ratio price provider ((DOC/USD) * 1e18 / (RIF/USD)) for DOC -> RIF in Solidity fork tests.
contract TestDocToRifPriceProvider {
  IPriceProviderSimple public immutable docUsdProvider;
  IPriceProviderSimple public immutable rifUsdProvider;

  constructor(IPriceProviderSimple docUsdProvider_, IPriceProviderSimple rifUsdProvider_) {
    docUsdProvider = docUsdProvider_;
    rifUsdProvider = rifUsdProvider_;
  }

  function peek() external view returns (bytes32, bool) {
    (bytes32 docRaw, bool docValid) = docUsdProvider.peek();
    (bytes32 rifRaw, bool rifValid) = rifUsdProvider.peek();
    return (bytes32((uint256(docRaw) * 1e18) / uint256(rifRaw)), docValid && rifValid);
  }
}

/// @notice Minimal Governor used in fork tests to verify post-migration governance execution.
contract RocTestGovernor is IGovernor {
  address public owner;
  address private authorizedChanger;

  error Unauthorized();

  constructor(address owner_) {
    owner = owner_;
  }

  function executeChange(IChangeContract changeContract_) external override {
    if (msg.sender != owner) revert Unauthorized();
    authorizedChanger = address(changeContract_);
    changeContract_.execute();
    authorizedChanger = address(0);
  }

  function isAuthorizedChanger(address changer_) external view override returns (bool) {
    return changer_ == authorizedChanger;
  }
}

/// @notice Test changer used to exercise post-migration governance over MocVendors.
contract MocVendorsSetMaxMarkupChanger is IChangeContract {
  IMocVendorsMaxMarkup public immutable MOC_VENDORS;
  uint256 public immutable NEW_MAX_MARKUP;

  constructor(IMocVendorsMaxMarkup mocVendors_, uint256 newMaxMarkup_) {
    MOC_VENDORS = mocVendors_;
    NEW_MAX_MARKUP = newMaxMarkup_;
  }

  function execute() external override {
    MOC_VENDORS.setMaxMarkup(NEW_MAX_MARKUP);
  }
}

/**
 * @title RocGovernanceMigrationChangerForkTest
 * @notice Executes RocGovernanceMigrationChanger against Rootstock mainnet RoC & MoC contracts.
 */
contract RocGovernanceMigrationChangerForkTest is Test {
  string internal constant MAINNET_PARAMS_PATH =
    "./ignition/modules/RocGovernanceMigrationChanger/parameters/rskMainnet.json";
  uint256 internal constant FORK_BLOCK = 9_500_000;

  address internal constant RIF_BUCKET = 0xA27024Ed70035E46dba712609fc2Afa1c97aA36A;
  address internal constant DOC_BUCKET = 0x697535055Aa7AfD2C280523C7B062b1F05284661;
  address internal constant RIF_QUEUE = 0x47f5014115d3bb29B20b5168Ee75050D6f8c3Bf1;
  address internal constant DOC_QUEUE = 0x2BBCBC2CD2F2655d5A4306637c46Bcf2E6D859f6;
  address internal constant USD_RIF_TOKEN = 0x3A15461d8aE0F0Fb5Fa2629e9DA7D66A794a6e37;
  address internal constant DOC_PRO_TOKEN = 0x6D46472D6c147970706eA41Db9CAAB79da9262c2;
  address internal constant RIF_PRO_TOKEN = 0x7350DbA61B7e33449eb10c6414dabD6DAeC098A9;
  address internal constant MOC_VENDORS = 0x5F69df7e853686a794c13be029FF228642C07012;

  address internal oldGovernor;
  address internal mocMultiCollateralGuard;
  address internal rifProSource;
  address internal rifProRecipient;
  uint256 internal rifProAmount;
  address internal expectedNewGovernorOwner;
  address internal oldGovernorOwner;
  address internal tasksRunner;
  address internal rifBeneficiary;
  address internal mimlabs;
  address internal rifToken;
  address internal mocToken;

  address[] internal legacyBuffers;
  address[] internal legacyReverseAuctions;
  address[] internal deprecatedTasks;
  address[] internal newTasks;

  RocTestGovernor internal newGovernor;
  MocRC20 internal rifPro;
  MocFeeDistributor internal mocFeeDistributor;
  MocFeeDistributor internal rocFeeDistributor;
  RocGovernanceMigrationChanger internal changer;

  event RocGovernanceMigrated(
    address indexed oldGovernor,
    address indexed newGovernor,
    address indexed rifProRecipient,
    uint256 rifProAmount
  );

  function setUp() public {
    vm.createSelectFork(
      vm.envOr("RSK_MAINNET_RPC_URL", string("https://public-node.rsk.co")),
      FORK_BLOCK
    );

    string memory params = vm.readFile(MAINNET_PARAMS_PATH);
    oldGovernor = _addr(params, "expectedOldGovernor");
    mocMultiCollateralGuard = _addr(params, "mocMultiCollateralGuard");
    rifProSource = _addr(params, "rifProSource");
    rifProRecipient = _addr(params, "rifProRecipient");
    rifProAmount = _uint(params, "rifProAmount");
    expectedNewGovernorOwner = _addr(params, "expectedNewGovernorOwner");
    tasksRunner = _addr(params, "tasksRunner");
    rifBeneficiary = _addr(params, "rifBeneficiary");
    mimlabs = _addr(params, "mimlabs");
    rifToken = _addr(params, "rifToken");
    mocToken = _addr(params, "mocToken");

    newGovernor = new RocTestGovernor(expectedNewGovernorOwner);

    MocFeeDistributor impl = new MocFeeDistributor();
    mocFeeDistributor = MocFeeDistributor(
      payable(
        address(
          new ERC1967Proxy(
            address(impl),
            abi.encodeCall(MocFeeDistributor.initialize, (oldGovernor, _addr(params, "mocPauser")))
          )
        )
      )
    );
    rocFeeDistributor = MocFeeDistributor(
      payable(
        address(
          new ERC1967Proxy(
            address(impl),
            abi.encodeCall(MocFeeDistributor.initialize, (oldGovernor, _addr(params, "rocPauser")))
          )
        )
      )
    );

    TestDocToRifPriceProvider docToRifProvider = new TestDocToRifPriceProvider(
      IPriceProviderSimple(_addr(params, "docUsdPriceProvider")),
      IPriceProviderSimple(_addr(params, "rifUsdCoinPair"))
    );

    _configureFeeDistributors(params, address(docToRifProvider));
    _deployNewTasks(params);

    legacyBuffers = vm.parseJsonAddressArray(
      params,
      ".RocGovernanceMigrationChanger.legacyBuffers"
    );
    legacyReverseAuctions = vm.parseJsonAddressArray(
      params,
      ".RocGovernanceMigrationChanger.legacyReverseAuctions"
    );
    deprecatedTasks = vm.parseJsonAddressArray(
      params,
      ".RocGovernanceMigrationChanger.deprecatedTasks"
    );

    rifPro = MocRC20(RIF_PRO_TOKEN);
    vm.prank(RIF_BUCKET);
    rifPro.mint(rifProSource, rifProAmount);

    changer = new RocGovernanceMigrationChanger(
      _buildGovParams(),
      _buildFlowParams(params, address(docToRifProvider)),
      legacyBuffers,
      legacyReverseAuctions,
      deprecatedTasks,
      newTasks
    );

    oldGovernorOwner = IOwnableView(oldGovernor).owner();
  }

  function testForkDerivesMigrationTargetsFromCollateralGuard() public view {
    assertEq(address(changer.mocMultiCollateralGuard()), mocMultiCollateralGuard);
    assertEq(address(changer.rifBucket()), RIF_BUCKET);
    assertEq(address(changer.docBucket()), DOC_BUCKET);
    assertEq(address(changer.rifQueue()), RIF_QUEUE);
    assertEq(address(changer.docQueue()), DOC_QUEUE);
    assertEq(address(changer.usdRifToken()), USD_RIF_TOKEN);
    assertEq(address(changer.docProToken()), DOC_PRO_TOKEN);
    assertEq(address(changer.rifProToken()), RIF_PRO_TOKEN);
    assertEq(address(changer.mocVendors()), MOC_VENDORS);
  }

  function testForkMigratesCoreRocContractsAndLeavesExcludedUnchanged() public {
    vm.prank(rifProSource);
    rifPro.approve(address(changer), rifProAmount);

    vm.expectEmit(true, true, true, true, address(changer));
    emit RocGovernanceMigrated(oldGovernor, address(newGovernor), rifProRecipient, rifProAmount);

    _executeFromOldGovernor(IChangeContract(address(changer)));

    _assertAllRocGovernors(address(newGovernor));
    assertEq(address(mocFeeDistributor.governor()), oldGovernor);
    _assertExcludedGovernorsUnchanged();
    assertTrue(changer.executed());
  }

  function testForkLocksRifProForOneYearAndAllowsRecipientWithdrawal() public {
    vm.prank(rifProRecipient);
    vm.expectRevert(RocGovernanceMigrationChanger.NotExecuted.selector);
    changer.withdrawRifPro();

    _executeMigration();

    uint256 expectedUnlock = changer.rifProUnlockTimestamp();
    assertEq(expectedUnlock, block.timestamp + 365 days);
    assertEq(rifPro.balanceOf(rifProSource), 0);
    assertEq(rifPro.balanceOf(address(changer)), rifProAmount);
    assertEq(rifPro.balanceOf(rifProRecipient), 0);
    assertFalse(changer.rifProWithdrawn());
    assertTrue(changer.executed());

    // Cannot withdraw before 365 days
    vm.warp(expectedUnlock - 1);
    vm.prank(rifProRecipient);
    vm.expectRevert(
      abi.encodeWithSelector(
        RocGovernanceMigrationChanger.RifProStillLocked.selector,
        expectedUnlock
      )
    );
    changer.withdrawRifPro();

    // Anyone can trigger withdrawal after 365 days, and funds always go to rifProRecipient
    vm.warp(expectedUnlock);
    vm.prank(rifProSource);
    changer.withdrawRifPro();

    assertEq(rifPro.balanceOf(address(changer)), 0);
    assertEq(rifPro.balanceOf(rifProRecipient), rifProAmount);
    assertTrue(changer.rifProWithdrawn());

    // Cannot withdraw twice
    vm.prank(rifProRecipient);
    vm.expectRevert(RocGovernanceMigrationChanger.RifProAlreadyWithdrawn.selector);
    changer.withdrawRifPro();
  }

  function testForkMigratesFlowsResetsLegacyThresholdsAndUpdatesTasks() public {
    _executeMigration();

    assertEq(address(mocFeeDistributor.governor()), oldGovernor);
    assertEq(address(rocFeeDistributor.governor()), address(newGovernor));
    assertEq(mocFeeDistributor.getConfiguredSourcesLength(), 4);
    assertEq(rocFeeDistributor.getConfiguredSourcesLength(), 11);

    for (uint256 i = 0; i < legacyBuffers.length; i++) {
      ILegacyBuffer buf = ILegacyBuffer(legacyBuffers[i]);
      uint256 count = buf.getNumOutputs();
      for (uint256 j = 0; j < count; j++) {
        (, , , uint256 outThresh) = buf.getOutput(j);
        assertEq(outThresh, 0);
      }
    }

    for (uint256 i = 0; i < deprecatedTasks.length; i++) {
      assertFalse(ITasksRunnerProbe(tasksRunner).containsTask(deprecatedTasks[i]));
    }
    for (uint256 i = 0; i < newTasks.length; i++) {
      assertTrue(ITasksRunnerProbe(tasksRunner).containsTask(newTasks[i]));
    }
  }

  function testForkCannotBeCalledDirectlyOrExecutedTwice() public {
    vm.prank(rifProSource);
    rifPro.approve(address(changer), rifProAmount);

    vm.expectRevert();
    changer.execute();

    _executeFromOldGovernor(IChangeContract(address(changer)));

    vm.expectRevert(RocGovernanceMigrationChanger.AlreadyExecuted.selector);
    _executeFromOldGovernor(IChangeContract(address(changer)));
  }

  function testForkExecutesGovernedMocVendorsChangeThroughNewGovernorAfterMigration() public {
    _executeMigration();

    uint256 previousMaxMarkup = IMocVendorsMaxMarkup(MOC_VENDORS).maxMarkup();
    uint256 newMaxMarkup = previousMaxMarkup + 1;
    MocVendorsSetMaxMarkupChanger parameterChanger = new MocVendorsSetMaxMarkupChanger(
      IMocVendorsMaxMarkup(MOC_VENDORS),
      newMaxMarkup
    );

    vm.prank(expectedNewGovernorOwner);
    newGovernor.executeChange(IChangeContract(address(parameterChanger)));

    assertEq(IMocVendorsMaxMarkup(MOC_VENDORS).maxMarkup(), newMaxMarkup);
  }

  function testForkRollsBackMigrationWhenFundingAllowanceOrBalanceIsInsufficient() public {
    vm.expectRevert();
    _executeFromOldGovernor(IChangeContract(address(changer)));
    _assertAllRocGovernors(oldGovernor);
    assertFalse(changer.executed());

    vm.startPrank(rifProSource);
    assertTrue(rifPro.transfer(address(newGovernor), 1));
    rifPro.approve(address(changer), rifProAmount);
    vm.stopPrank();

    vm.expectRevert();
    _executeFromOldGovernor(IChangeContract(address(changer)));
    _assertAllRocGovernors(oldGovernor);
    assertFalse(changer.executed());
  }

  function _deployNewTasks(string memory params) internal {
    address docToken = _addr(params, "docToken");
    newTasks.push(address(new TaskIngestSources(address(mocFeeDistributor), 10, 300, 36000)));
    newTasks.push(
      address(new TaskExecuteSwap(address(mocFeeDistributor), address(0), mocToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(mocFeeDistributor), mocToken, address(0), 300, 36000))
    );
    newTasks.push(address(new TaskIngestSources(address(rocFeeDistributor), 10, 300, 36000)));
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), address(0), mocToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), rifToken, mocToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), mocToken, rifToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), docToken, mocToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), mocToken, docToken, 300, 36000))
    );
    newTasks.push(
      address(new TaskExecuteSwap(address(rocFeeDistributor), docToken, rifToken, 300, 36000))
    );
  }

  function _buildGovParams()
    internal
    view
    returns (RocGovernanceMigrationChanger.GovernanceMigrationParams memory)
  {
    return
      RocGovernanceMigrationChanger.GovernanceMigrationParams({
        expectedOldGovernor: IGovernor(oldGovernor),
        newGovernor: IGovernor(address(newGovernor)),
        expectedNewGovernorOwner: expectedNewGovernorOwner,
        mocMultiCollateralGuard: IMocMultiCollateralGuard(mocMultiCollateralGuard),
        rifProSource: rifProSource,
        rifProRecipient: rifProRecipient,
        rifProAmount: rifProAmount
      });
  }

  function _buildFlowParams(
    string memory params,
    address docToRifProvider
  ) internal view returns (RocGovernanceMigrationChanger.FlowMigrationParams memory) {
    return
      RocGovernanceMigrationChanger.FlowMigrationParams({
        mocFeeDistributor: IMocFeeDistributor(address(mocFeeDistributor)),
        rocFeeDistributor: IMocFeeDistributor(address(rocFeeDistributor)),
        coiner: ICoiner(_addr(params, "coiner")),
        mocInrate: IMoCInrate(_addr(params, "mocInrate")),
        tasksRunner: ITasksRunner(tasksRunner),
        rifUsdCoinPair: ICoinPairPriceWhitelist(_addr(params, "rifUsdCoinPair")),
        docToRifPriceProvider: docToRifProvider,
        coldWallet: _addr(params, "coldWallet")
      });
  }

  function _configureFeeDistributors(string memory params, address docToRifProvider) internal {
    vm.mockCall(
      oldGovernor,
      abi.encodeCall(IGovernor.isAuthorizedChanger, (address(this))),
      abi.encode(true)
    );

    address commonSwapper = _addr(params, "commonSwapper");
    address multihopSwapper = _addr(params, "multihopSwapper");
    address docToken = _addr(params, "docToken");

    // MoC swap configs (2)
    mocFeeDistributor.setSwapConfig(
      address(0),
      mocToken,
      commonSwapper,
      _addr(params, "rbtcToMocPriceProvider"),
      _uint(params, "rbtcToMocOrderThreshold"),
      _uint(params, "rbtcToMocSlippage")
    );
    mocFeeDistributor.setSwapConfig(
      mocToken,
      address(0),
      commonSwapper,
      _addr(params, "mocToRbtcPriceProvider"),
      _uint(params, "mocToRbtcOrderThreshold"),
      _uint(params, "mocToRbtcSlippage")
    );

    // RoC swap configs (6)
    rocFeeDistributor.setSwapConfig(
      address(0),
      mocToken,
      commonSwapper,
      _addr(params, "rbtcToMocPriceProvider"),
      _uint(params, "rbtcToMocOrderThreshold"),
      _uint(params, "rbtcToMocSlippage")
    );
    rocFeeDistributor.setSwapConfig(
      rifToken,
      mocToken,
      multihopSwapper,
      _addr(params, "rifToMocPriceProvider"),
      _uint(params, "rifToMocOrderThreshold"),
      _uint(params, "rifToMocSlippage")
    );
    rocFeeDistributor.setSwapConfig(
      mocToken,
      rifToken,
      multihopSwapper,
      _addr(params, "mocToRifPriceProvider"),
      _uint(params, "mocToRifOrderThreshold"),
      _uint(params, "mocToRifSlippage")
    );
    rocFeeDistributor.setSwapConfig(
      docToken,
      mocToken,
      multihopSwapper,
      _addr(params, "docToMocPriceProvider"),
      _uint(params, "docToMocOrderThreshold"),
      _uint(params, "docToMocSlippage")
    );
    rocFeeDistributor.setSwapConfig(
      mocToken,
      docToken,
      multihopSwapper,
      _addr(params, "mocToDocPriceProvider"),
      _uint(params, "mocToDocOrderThreshold"),
      _uint(params, "mocToDocSlippage")
    );
    rocFeeDistributor.setSwapConfig(
      docToken,
      rifToken,
      multihopSwapper,
      docToRifProvider,
      _uint(params, "docToRifOrderThreshold"),
      _uint(params, "docToRifSlippage")
    );

    _configureMocSources(params);
    _configureRocSources(params, docToken);

    vm.clearMockedCalls();
  }

  function _configureMocSources(string memory params) internal {
    address supporters = _addr(params, "supporters");
    address btcUsdCoinPair = _addr(params, "btcUsdCoinPair");
    address mocV1Protocol = _addr(params, "mocV1Protocol");
    address coldWallet = _addr(params, "coldWallet");

    MocFeeDistributor.RouteRule[] memory coinerRules = new MocFeeDistributor.RouteRule[](4);
    coinerRules[0] = MocFeeDistributor.RouteRule(coldWallet, mocToken, 25e16);
    coinerRules[1] = MocFeeDistributor.RouteRule(supporters, mocToken, 525e15);
    coinerRules[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 225e14);
    coinerRules[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 2025e14);
    mocFeeDistributor.configureSource(
      keccak256("COINER"),
      mocToken,
      _uint(params, "coinerMocThreshold"),
      coinerRules
    );

    MocFeeDistributor.RouteRule[] memory mocFeesMocRules = new MocFeeDistributor.RouteRule[](5);
    mocFeesMocRules[0] = MocFeeDistributor.RouteRule(mimlabs, mocToken, 5e17);
    mocFeesMocRules[1] = MocFeeDistributor.RouteRule(supporters, mocToken, 28e16);
    mocFeesMocRules[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 12e15);
    mocFeesMocRules[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 108e15);
    mocFeesMocRules[4] = MocFeeDistributor.RouteRule(mocV1Protocol, address(0), 1e17);
    mocFeeDistributor.configureSource(
      keccak256("MOC_V1_FEES"),
      mocToken,
      _uint(params, "mocV1FeesMocThreshold"),
      mocFeesMocRules
    );

    MocFeeDistributor.RouteRule[] memory mocFeesRbtcRules = new MocFeeDistributor.RouteRule[](5);
    mocFeesRbtcRules[0] = MocFeeDistributor.RouteRule(mimlabs, address(0), 5e17);
    mocFeesRbtcRules[1] = MocFeeDistributor.RouteRule(mocV1Protocol, address(0), 1e17);
    mocFeesRbtcRules[2] = MocFeeDistributor.RouteRule(supporters, mocToken, 28e16);
    mocFeesRbtcRules[3] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 12e15);
    mocFeesRbtcRules[4] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 108e15);
    mocFeeDistributor.configureSource(
      keccak256("MOC_V1_FEES"),
      address(0),
      _uint(params, "mocV1FeesRbtcThreshold"),
      mocFeesRbtcRules
    );

    MocFeeDistributor.RouteRule[] memory mocWeeklyRbtcRules = new MocFeeDistributor.RouteRule[](4);
    mocWeeklyRbtcRules[0] = MocFeeDistributor.RouteRule(mimlabs, address(0), 5e17);
    mocWeeklyRbtcRules[1] = MocFeeDistributor.RouteRule(supporters, mocToken, 35e16);
    mocWeeklyRbtcRules[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 15e15);
    mocWeeklyRbtcRules[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 135e15);
    mocFeeDistributor.configureSource(
      keccak256("MOC_V1_WEEKLY"),
      address(0),
      _uint(params, "mocV1WeeklyRbtcThreshold"),
      mocWeeklyRbtcRules
    );
  }

  function _configureRocSources(string memory params, address docToken) internal {
    address btcUsdCoinPair = _addr(params, "btcUsdCoinPair");
    address rifUsdCoinPair = _addr(params, "rifUsdCoinPair");

    MocFeeDistributor.RouteRule[] memory rifFeesMoc = new MocFeeDistributor.RouteRule[](5);
    rifFeesMoc[0] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 15e16);
    rifFeesMoc[1] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 75e14);
    rifFeesMoc[2] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 675e14);
    rifFeesMoc[3] = MocFeeDistributor.RouteRule(RIF_BUCKET, rifToken, 25e16);
    rifFeesMoc[4] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 525e15);
    rocFeeDistributor.configureSource(
      keccak256("RIF_BUCKET_FEES"),
      mocToken,
      _uint(params, "rifBucketFeesMocThreshold"),
      rifFeesMoc
    );

    MocFeeDistributor.RouteRule[] memory rifFeesRif = new MocFeeDistributor.RouteRule[](4);
    rifFeesRif[0] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 7e17);
    rifFeesRif[1] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 2e17);
    rifFeesRif[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 1e16);
    rifFeesRif[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 9e16);
    rocFeeDistributor.configureSource(
      keccak256("RIF_BUCKET_FEES"),
      rifToken,
      _uint(params, "rifBucketFeesRifThreshold"),
      rifFeesRif
    );

    MocFeeDistributor.RouteRule[] memory rifWeeklyRif = new MocFeeDistributor.RouteRule[](4);
    rifWeeklyRif[0] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 7e17);
    rifWeeklyRif[1] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 15e16);
    rifWeeklyRif[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 15e15);
    rifWeeklyRif[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 135e15);
    rocFeeDistributor.configureSource(
      keccak256("RIF_BUCKET_WEEKLY"),
      rifToken,
      _uint(params, "rifBucketWeeklyRifThreshold"),
      rifWeeklyRif
    );

    MocFeeDistributor.RouteRule[] memory rifReb = new MocFeeDistributor.RouteRule[](1);
    rifReb[0] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 1e18);
    rocFeeDistributor.configureSource(
      keccak256("RIF_REBALANCE"),
      rifToken,
      _uint(params, "rifRebalanceRifThreshold"),
      rifReb
    );

    MocFeeDistributor.RouteRule[] memory docFeesMoc = new MocFeeDistributor.RouteRule[](5);
    docFeesMoc[0] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 15e16);
    docFeesMoc[1] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 75e14);
    docFeesMoc[2] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 675e14);
    docFeesMoc[3] = MocFeeDistributor.RouteRule(DOC_BUCKET, docToken, 25e16);
    docFeesMoc[4] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 525e15);
    rocFeeDistributor.configureSource(
      keccak256("DOC_BUCKET_FEES"),
      mocToken,
      _uint(params, "docBucketFeesMocThreshold"),
      docFeesMoc
    );

    MocFeeDistributor.RouteRule[] memory docFeesDoc = new MocFeeDistributor.RouteRule[](4);
    docFeesDoc[0] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 7e17);
    docFeesDoc[1] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 2e17);
    docFeesDoc[2] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 1e16);
    docFeesDoc[3] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 9e16);
    rocFeeDistributor.configureSource(
      keccak256("DOC_BUCKET_FEES"),
      docToken,
      _uint(params, "docBucketFeesDocThreshold"),
      docFeesDoc
    );

    MocFeeDistributor.RouteRule[] memory docWeeklyDoc = new MocFeeDistributor.RouteRule[](3);
    docWeeklyDoc[0] = MocFeeDistributor.RouteRule(rifBeneficiary, rifToken, 7e17);
    docWeeklyDoc[1] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 3e16);
    docWeeklyDoc[2] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 27e16);
    rocFeeDistributor.configureSource(
      keccak256("DOC_BUCKET_WEEKLY"),
      docToken,
      _uint(params, "docBucketWeeklyDocThreshold"),
      docWeeklyDoc
    );

    MocFeeDistributor.RouteRule[] memory docReb = new MocFeeDistributor.RouteRule[](1);
    docReb[0] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 1e18);
    rocFeeDistributor.configureSource(
      keccak256("DOC_REBALANCE"),
      docToken,
      _uint(params, "docRebalanceDocThreshold"),
      docReb
    );

    MocFeeDistributor.RouteRule[] memory guardGas = new MocFeeDistributor.RouteRule[](1);
    guardGas[0] = MocFeeDistributor.RouteRule(tasksRunner, mocToken, 1e18);
    rocFeeDistributor.configureSource(
      keccak256("GUARD_GAS_REFUND"),
      address(0),
      _uint(params, "guardGasRefundRbtcThreshold"),
      guardGas
    );

    MocFeeDistributor.RouteRule[] memory guardPrice = new MocFeeDistributor.RouteRule[](2);
    guardPrice[0] = MocFeeDistributor.RouteRule(btcUsdCoinPair, mocToken, 5e17);
    guardPrice[1] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 5e17);
    rocFeeDistributor.configureSource(
      keccak256("GUARD_PRICE_FEES"),
      address(0),
      _uint(params, "guardPriceFeesRbtcThreshold"),
      guardPrice
    );

    MocFeeDistributor.RouteRule[] memory rskLabs = new MocFeeDistributor.RouteRule[](1);
    rskLabs[0] = MocFeeDistributor.RouteRule(rifUsdCoinPair, mocToken, 1e18);
    rocFeeDistributor.configureSource(
      keccak256("RSK_LABS"),
      address(0),
      _uint(params, "rskLabsRbtcThreshold"),
      rskLabs
    );
  }

  function _executeMigration() internal {
    vm.prank(rifProSource);
    rifPro.approve(address(changer), rifProAmount);
    _executeFromOldGovernor(IChangeContract(address(changer)));
  }

  function _executeFromOldGovernor(IChangeContract changeContract) internal {
    vm.prank(oldGovernorOwner);
    IGovernor(oldGovernor).executeChange(changeContract);
  }

  function _assertAllRocGovernors(address expectedGovernor) internal view {
    address[10] memory targets = [
      mocMultiCollateralGuard,
      RIF_BUCKET,
      DOC_BUCKET,
      RIF_QUEUE,
      DOC_QUEUE,
      USD_RIF_TOKEN,
      DOC_PRO_TOKEN,
      RIF_PRO_TOKEN,
      MOC_VENDORS,
      address(rocFeeDistributor)
    ];
    for (uint256 i = 0; i < targets.length; i++) {
      assertEq(IGoverned(targets[i]).governor(), expectedGovernor);
    }
  }

  function _assertExcludedGovernorsUnchanged() internal view {
    address[9] memory excluded = [
      0x9C66296938d849802fFa879A20fdC11B58C55851,
      0x6C22ff31fbdF725d30F206efFF9f8a2a11fAf948,
      0xfc5E1B8468327B60cA1C6e32672249De9a10FfDc,
      0x09A84d61c1A10f1D5fb3267DFb00D16ca0DaCC30,
      0x9Ea22Ca83dD42A4b8E4C797bBcd6dFE4413EE8F8,
      0x323f6117A256E8f697Ac8d2816eb71e9B7134809,
      0xd3D1aFc638cEF2C55D2Ee33e0C355972f11Be065,
      0x883e3433c236Abd3c301FFc9B59EA478C0C21c9a,
      0x3EB689a01c4e8ccaC7c72097104FF37Ccf907bBE
    ];
    for (uint256 i = 0; i < excluded.length; i++) {
      assertEq(IGoverned(excluded[i]).governor(), oldGovernor);
    }
  }

  function _addr(string memory params, string memory key) internal pure returns (address) {
    return vm.parseJsonAddress(params, string.concat(".RocGovernanceMigrationChanger.", key));
  }

  function _uint(string memory params, string memory key) internal pure returns (uint256) {
    return
      vm.parseUint(
        vm.parseJsonString(params, string.concat(".RocGovernanceMigrationChanger.", key))
      );
  }
}
