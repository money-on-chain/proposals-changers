import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { ethers } from "ethers";
import { batchModule } from "ignition-utils";

const COINBASE = "0x0000000000000000000000000000000000000000";
const INTERIM_GOVERNOR_ARTIFACT =
  "@moc/main/contracts/governance/InterimGovernor.sol:InterimGovernor";
const FEE_DISTRIBUTOR_ARTIFACT =
  "@moc/flow-v31/contracts/feeDistributor/MocFeeDistributor.sol:MocFeeDistributor";
const ERC1967_PROXY_ARTIFACT =
  "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy";
const PRICE_PROVIDER_DIV_ARTIFACT =
  "@moc/price-oracle-interfaces/contracts/PriceProviderDiv.sol:PriceProviderDiv";
const TASK_INGEST_SOURCES_ARTIFACT =
  "@moc/oracles/contracts/tasks/mocFlow/feeDistributor/TaskIngestSources.sol:TaskIngestSources";
const TASK_EXECUTE_SWAP_ARTIFACT =
  "@moc/oracles/contracts/tasks/mocFlow/feeDistributor/TaskExecuteSwap.sol:TaskExecuteSwap";

const SOURCE_COINER = ethers.keccak256(ethers.toUtf8Bytes("COINER"));
const SOURCE_MOC_V1_FEES = ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_FEES"));
const SOURCE_MOC_V1_WEEKLY = ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_WEEKLY"));
const SOURCE_RSK_LABS = ethers.keccak256(ethers.toUtf8Bytes("RSK_LABS"));

const SOURCE_RIF_BUCKET_FEES = ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_FEES"));
const SOURCE_RIF_BUCKET_WEEKLY = ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_WEEKLY"));
const SOURCE_RIF_REBALANCE = ethers.keccak256(ethers.toUtf8Bytes("RIF_REBALANCE"));
const SOURCE_DOC_BUCKET_FEES = ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_FEES"));
const SOURCE_DOC_BUCKET_WEEKLY = ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_WEEKLY"));
const SOURCE_DOC_REBALANCE = ethers.keccak256(ethers.toUtf8Bytes("DOC_REBALANCE"));
const SOURCE_GUARD_GAS_REFUND = ethers.keccak256(ethers.toUtf8Bytes("GUARD_GAS_REFUND"));
const SOURCE_GUARD_PRICE_FEES = ethers.keccak256(ethers.toUtf8Bytes("GUARD_PRICE_FEES"));

const RocGovernanceMigrationChangerModule = buildModule("RocGovernanceMigrationChanger", (m) => {
  // Governance migration params
  const expectedOldGovernor = m.getParameter("expectedOldGovernor");
  const newGovernor = m.getParameter("newGovernor");
  const expectedNewGovernorOwner = m.getParameter("expectedNewGovernorOwner");
  const mocMultiCollateralGuard = m.getParameter("mocMultiCollateralGuard");
  const rifProSource = m.getParameter("rifProSource");
  const rifProRecipient = m.getParameter("rifProRecipient");
  const rifProAmount = m.getParameter("rifProAmount");

  // Flow migration params
  const mocPauser = m.getParameter("mocPauser");
  const rocPauser = m.getParameter("rocPauser");
  const coiner = m.getParameter("coiner");
  const mocInrate = m.getParameter("mocInrate");
  const tasksRunner = m.getParameter("tasksRunner");
  const mocToken = m.getParameter("mocToken");
  const rifToken = m.getParameter("rifToken");
  const docToken = m.getParameter("docToken");
  const mocV1Protocol = m.getParameter("mocV1Protocol");
  const coldWallet = m.getParameter("coldWallet");
  const mimlabs = m.getParameter("mimlabs");
  const supporters = m.getParameter("supporters");
  const btcUsdCoinPair = m.getParameter("btcUsdCoinPair");
  const rifUsdCoinPair = m.getParameter("rifUsdCoinPair");
  const rifBeneficiary = m.getParameter("rifBeneficiary");

  // Swappers & price providers
  const commonSwapper = m.getParameter("commonSwapper");
  const multihopSwapper = m.getParameter("multihopSwapper");
  const rbtcToMocPriceProvider = m.getParameter("rbtcToMocPriceProvider");
  const mocToRbtcPriceProvider = m.getParameter("mocToRbtcPriceProvider");
  const rifToMocPriceProvider = m.getParameter("rifToMocPriceProvider");
  const mocToRifPriceProvider = m.getParameter("mocToRifPriceProvider");
  const docToMocPriceProvider = m.getParameter("docToMocPriceProvider");
  const mocToDocPriceProvider = m.getParameter("mocToDocPriceProvider");
  const docUsdPriceProvider = m.getParameter("docUsdPriceProvider");

  // Swap thresholds & slippages
  const rbtcToMocOrderThreshold = m.getParameter("rbtcToMocOrderThreshold");
  const rbtcToMocSlippage = m.getParameter("rbtcToMocSlippage");
  const mocToRbtcOrderThreshold = m.getParameter("mocToRbtcOrderThreshold");
  const mocToRbtcSlippage = m.getParameter("mocToRbtcSlippage");
  const rifToMocOrderThreshold = m.getParameter("rifToMocOrderThreshold");
  const rifToMocSlippage = m.getParameter("rifToMocSlippage");
  const mocToRifOrderThreshold = m.getParameter("mocToRifOrderThreshold");
  const mocToRifSlippage = m.getParameter("mocToRifSlippage");
  const docToMocOrderThreshold = m.getParameter("docToMocOrderThreshold");
  const docToMocSlippage = m.getParameter("docToMocSlippage");
  const mocToDocOrderThreshold = m.getParameter("mocToDocOrderThreshold");
  const mocToDocSlippage = m.getParameter("mocToDocSlippage");
  const docToRifOrderThreshold = m.getParameter("docToRifOrderThreshold");
  const docToRifSlippage = m.getParameter("docToRifSlippage");

  // Source ingestion thresholds
  const coinerMocThreshold = m.getParameter("coinerMocThreshold");
  const mocV1FeesMocThreshold = m.getParameter("mocV1FeesMocThreshold");
  const mocV1FeesRbtcThreshold = m.getParameter("mocV1FeesRbtcThreshold");
  const mocV1WeeklyRbtcThreshold = m.getParameter("mocV1WeeklyRbtcThreshold");
  const rskLabsRbtcThreshold = m.getParameter("rskLabsRbtcThreshold");
  const rifBucketFeesMocThreshold = m.getParameter("rifBucketFeesMocThreshold");
  const rifBucketFeesRifThreshold = m.getParameter("rifBucketFeesRifThreshold");
  const rifBucketWeeklyRifThreshold = m.getParameter("rifBucketWeeklyRifThreshold");
  const rifRebalanceRifThreshold = m.getParameter("rifRebalanceRifThreshold");
  const docBucketFeesMocThreshold = m.getParameter("docBucketFeesMocThreshold");
  const docBucketFeesDocThreshold = m.getParameter("docBucketFeesDocThreshold");
  const docBucketWeeklyDocThreshold = m.getParameter("docBucketWeeklyDocThreshold");
  const docRebalanceDocThreshold = m.getParameter("docRebalanceDocThreshold");
  const guardGasRefundRbtcThreshold = m.getParameter("guardGasRefundRbtcThreshold");
  const guardPriceFeesRbtcThreshold = m.getParameter("guardPriceFeesRbtcThreshold");

  // Legacy flow retirement & task parameters
  const legacyBuffers = m.getParameter("legacyBuffers");
  const legacyReverseAuctions = m.getParameter("legacyReverseAuctions");
  const deprecatedTasks = m.getParameter("deprecatedTasks");
  const maxIngestions = m.getParameter("maxIngestions");
  const swapTaskBaseSleepTime = m.getParameter("swapTaskBaseSleepTime");
  const swapTaskMaxSleepTime = m.getParameter("swapTaskMaxSleepTime");

  // Derive RIF and DOC buckets from MocMultiCollateralGuard
  const guardContract = m.contractAt("IMocMultiCollateralGuard", mocMultiCollateralGuard, {
    id: "MocMultiCollateralGuardRef",
  });
  const rifBucket = m.staticCall(guardContract, "buckets", [0], 0, { id: "ReadRifBucket" });
  const docBucket = m.staticCall(guardContract, "buckets", [1], 0, { id: "ReadDocBucket" });

  // 1. Deploy InterimGovernor + shared MocFeeDistributor implementation + 2 UUPS proxies.
  // Configuring routes & swap configs in Ignition keeps RocGovernanceMigrationChanger.execute()
  // well below Rootstock's 6.8M block gas limit.
  const interimGovernor = m.contract(INTERIM_GOVERNOR_ARTIFACT, [], {
    id: "FlowInterimGovernor",
  });
  const feeDistributorImplementation = m.contract(FEE_DISTRIBUTOR_ARTIFACT, [], {
    id: "MocFeeDistributorImplementation",
  });

  const mocInitData = m.encodeFunctionCall(
    feeDistributorImplementation,
    "initialize",
    [interimGovernor, mocPauser],
    { id: "EncodeMocFeeDistributorInit" },
  );
  const mocFeeDistributorProxy = m.contract(
    ERC1967_PROXY_ARTIFACT,
    [feeDistributorImplementation, mocInitData],
    { id: "MocFeeDistributorProxy" },
  );
  const mocFeeDistributor = m.contractAt(FEE_DISTRIBUTOR_ARTIFACT, mocFeeDistributorProxy, {
    id: "MocFeeDistributor",
  });

  const rocInitData = m.encodeFunctionCall(
    feeDistributorImplementation,
    "initialize",
    [interimGovernor, rocPauser],
    { id: "EncodeRocFeeDistributorInit" },
  );
  const rocFeeDistributorProxy = m.contract(
    ERC1967_PROXY_ARTIFACT,
    [feeDistributorImplementation, rocInitData],
    { id: "RocFeeDistributorProxy" },
  );
  const rocFeeDistributor = m.contractAt(FEE_DISTRIBUTOR_ARTIFACT, rocFeeDistributorProxy, {
    id: "RocFeeDistributor",
  });

  // 2. Deploy DOC -> RIF price provider ((DOC/USD) / (RIF/USD)) over live docUsdPriceProvider & rifUsdCoinPair
  const docToRifPriceProvider = m.contract(
    PRICE_PROVIDER_DIV_ARTIFACT,
    [docUsdPriceProvider, rifUsdCoinPair],
    { id: "DocToRifPriceProvider" },
  );

  // 3. Configure MoC MocFeeDistributor (2 swap pairs, 3 sources / 4 flows) & hand off to oldGovernor
  const mocConfigCalls = [
    m.call(
      mocFeeDistributor,
      "setSwapConfig",
      [
        COINBASE,
        mocToken,
        commonSwapper,
        rbtcToMocPriceProvider,
        rbtcToMocOrderThreshold,
        rbtcToMocSlippage,
      ],
      { id: "MocSwapConfigRbtcToMoc" },
    ),
    m.call(
      mocFeeDistributor,
      "setSwapConfig",
      [
        mocToken,
        COINBASE,
        commonSwapper,
        mocToRbtcPriceProvider,
        mocToRbtcOrderThreshold,
        mocToRbtcSlippage,
      ],
      { id: "MocSwapConfigMocToRbtc" },
    ),
    m.call(
      mocFeeDistributor,
      "configureSource",
      [
        SOURCE_COINER,
        mocToken,
        coinerMocThreshold,
        [
          { recipient: coldWallet, tokenOut: mocToken, pct: 250000000000000000n },
          { recipient: supporters, tokenOut: mocToken, pct: 525000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 22500000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 202500000000000000n },
        ],
      ],
      { id: "ConfigureMocSourceCoiner" },
    ),
    m.call(
      mocFeeDistributor,
      "configureSource",
      [
        SOURCE_MOC_V1_FEES,
        mocToken,
        mocV1FeesMocThreshold,
        [
          { recipient: mimlabs, tokenOut: mocToken, pct: 500000000000000000n },
          { recipient: supporters, tokenOut: mocToken, pct: 280000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 12000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 108000000000000000n },
          { recipient: mocV1Protocol, tokenOut: COINBASE, pct: 100000000000000000n },
        ],
      ],
      { id: "ConfigureMocSourceV1FeesMoc" },
    ),
    m.call(
      mocFeeDistributor,
      "configureSource",
      [
        SOURCE_MOC_V1_FEES,
        COINBASE,
        mocV1FeesRbtcThreshold,
        [
          { recipient: mimlabs, tokenOut: COINBASE, pct: 500000000000000000n },
          { recipient: mocV1Protocol, tokenOut: COINBASE, pct: 100000000000000000n },
          { recipient: supporters, tokenOut: mocToken, pct: 280000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 12000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 108000000000000000n },
        ],
      ],
      { id: "ConfigureMocSourceV1FeesRbtc" },
    ),
    m.call(
      mocFeeDistributor,
      "configureSource",
      [
        SOURCE_MOC_V1_WEEKLY,
        COINBASE,
        mocV1WeeklyRbtcThreshold,
        [
          { recipient: mimlabs, tokenOut: COINBASE, pct: 500000000000000000n },
          { recipient: supporters, tokenOut: mocToken, pct: 350000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 15000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 135000000000000000n },
        ],
      ],
      { id: "ConfigureMocSourceV1Weekly" },
    ),
  ];

  const handOffMocDistributor = m.call(mocFeeDistributor, "changeGovernor", [expectedOldGovernor], {
    id: "HandOffMocFeeDistributorToOldGovernor",
    after: mocConfigCalls,
  });

  // 4. Configure RoC MocFeeDistributor (6 swap pairs, 9 sources / 11 flows with MIP264901)
  //    & hand off to expectedOldGovernor (atomic hand-off to newGovernor happens in execute()).
  const rocConfigCalls = [
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        COINBASE,
        mocToken,
        commonSwapper,
        rbtcToMocPriceProvider,
        rbtcToMocOrderThreshold,
        rbtcToMocSlippage,
      ],
      { id: "RocSwapConfigRbtcToMoc" },
    ),
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        rifToken,
        mocToken,
        multihopSwapper,
        rifToMocPriceProvider,
        rifToMocOrderThreshold,
        rifToMocSlippage,
      ],
      { id: "RocSwapConfigRifToMoc" },
    ),
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        mocToken,
        rifToken,
        multihopSwapper,
        mocToRifPriceProvider,
        mocToRifOrderThreshold,
        mocToRifSlippage,
      ],
      { id: "RocSwapConfigMocToRif" },
    ),
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        docToken,
        mocToken,
        multihopSwapper,
        docToMocPriceProvider,
        docToMocOrderThreshold,
        docToMocSlippage,
      ],
      { id: "RocSwapConfigDocToMoc" },
    ),
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        mocToken,
        docToken,
        multihopSwapper,
        mocToDocPriceProvider,
        mocToDocOrderThreshold,
        mocToDocSlippage,
      ],
      { id: "RocSwapConfigMocToDoc" },
    ),
    m.call(
      rocFeeDistributor,
      "setSwapConfig",
      [
        docToken,
        rifToken,
        multihopSwapper,
        docToRifPriceProvider,
        docToRifOrderThreshold,
        docToRifSlippage,
      ],
      { id: "RocSwapConfigDocToRif" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_RIF_BUCKET_FEES,
        mocToken,
        rifBucketFeesMocThreshold,
        [
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 150000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 7500000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 67500000000000000n },
          { recipient: rifBucket, tokenOut: rifToken, pct: 250000000000000000n },
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 525000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceRifFeesMoc" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_RIF_BUCKET_FEES,
        rifToken,
        rifBucketFeesRifThreshold,
        [
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 700000000000000000n },
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 200000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 10000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 90000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceRifFeesRif" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_RIF_BUCKET_WEEKLY,
        rifToken,
        rifBucketWeeklyRifThreshold,
        [
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 700000000000000000n },
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 150000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 15000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 135000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceRifWeekly" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_RIF_REBALANCE,
        rifToken,
        rifRebalanceRifThreshold,
        [{ recipient: tasksRunner, tokenOut: mocToken, pct: 1000000000000000000n }],
      ],
      { id: "ConfigureRocSourceRifRebalance" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_DOC_BUCKET_FEES,
        mocToken,
        docBucketFeesMocThreshold,
        [
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 150000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 7500000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 67500000000000000n },
          { recipient: docBucket, tokenOut: docToken, pct: 250000000000000000n },
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 525000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceDocFeesMoc" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_DOC_BUCKET_FEES,
        docToken,
        docBucketFeesDocThreshold,
        [
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 700000000000000000n },
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 200000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 10000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 90000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceDocFeesDoc" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_DOC_BUCKET_WEEKLY,
        docToken,
        docBucketWeeklyDocThreshold,
        [
          { recipient: rifBeneficiary, tokenOut: rifToken, pct: 700000000000000000n },
          { recipient: tasksRunner, tokenOut: mocToken, pct: 30000000000000000n },
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 270000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceDocWeekly" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_DOC_REBALANCE,
        docToken,
        docRebalanceDocThreshold,
        [{ recipient: tasksRunner, tokenOut: mocToken, pct: 1000000000000000000n }],
      ],
      { id: "ConfigureRocSourceDocRebalance" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_GUARD_GAS_REFUND,
        COINBASE,
        guardGasRefundRbtcThreshold,
        [{ recipient: tasksRunner, tokenOut: mocToken, pct: 1000000000000000000n }],
      ],
      { id: "ConfigureRocSourceGuardGasRefund" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_GUARD_PRICE_FEES,
        COINBASE,
        guardPriceFeesRbtcThreshold,
        [
          { recipient: btcUsdCoinPair, tokenOut: mocToken, pct: 500000000000000000n },
          { recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 500000000000000000n },
        ],
      ],
      { id: "ConfigureRocSourceGuardPriceFees" },
    ),
    m.call(
      rocFeeDistributor,
      "configureSource",
      [
        SOURCE_RSK_LABS,
        COINBASE,
        rskLabsRbtcThreshold,
        [{ recipient: rifUsdCoinPair, tokenOut: mocToken, pct: 1000000000000000000n }],
      ],
      { id: "ConfigureRocSourceRskLabs" },
    ),
  ];

  const handOffRocDistributor = m.call(rocFeeDistributor, "changeGovernor", [expectedOldGovernor], {
    id: "HandOffRocFeeDistributorToOldGovernor",
    after: rocConfigCalls,
  });

  // 5. Deploy TasksRunner tasks (3 for MoC, 7 for RoC)
  const mocTaskIngest = m.contract(
    TASK_INGEST_SOURCES_ARTIFACT,
    [mocFeeDistributor, maxIngestions, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "MocTaskIngestSources" },
  );
  const mocTaskSwapRbtcToMoc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [mocFeeDistributor, COINBASE, mocToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "MocTaskExecuteSwapRbtcToMoc" },
  );
  const mocTaskSwapMocToRbtc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [mocFeeDistributor, mocToken, COINBASE, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "MocTaskExecuteSwapMocToRbtc" },
  );

  const rocTaskIngest = m.contract(
    TASK_INGEST_SOURCES_ARTIFACT,
    [rocFeeDistributor, maxIngestions, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskIngestSources" },
  );
  const rocTaskSwapRbtcToMoc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, COINBASE, mocToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapRbtcToMoc" },
  );
  const rocTaskSwapRifToMoc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, rifToken, mocToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapRifToMoc" },
  );
  const rocTaskSwapMocToRif = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, mocToken, rifToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapMocToRif" },
  );
  const rocTaskSwapDocToMoc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, docToken, mocToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapDocToMoc" },
  );
  const rocTaskSwapMocToDoc = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, mocToken, docToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapMocToDoc" },
  );
  const rocTaskSwapDocToRif = m.contract(
    TASK_EXECUTE_SWAP_ARTIFACT,
    [rocFeeDistributor, docToken, rifToken, swapTaskBaseSleepTime, swapTaskMaxSleepTime],
    { id: "RocTaskExecuteSwapDocToRif" },
  );

  const newTasks = [
    mocTaskIngest,
    mocTaskSwapRbtcToMoc,
    mocTaskSwapMocToRbtc,
    rocTaskIngest,
    rocTaskSwapRbtcToMoc,
    rocTaskSwapRifToMoc,
    rocTaskSwapMocToRif,
    rocTaskSwapDocToMoc,
    rocTaskSwapMocToDoc,
    rocTaskSwapDocToRif,
  ];

  const rocGovernanceMigrationChanger = m.contract(
    "RocGovernanceMigrationChanger",
    [
      {
        expectedOldGovernor,
        newGovernor,
        expectedNewGovernorOwner,
        mocMultiCollateralGuard,
        rifProSource,
        rifProRecipient,
        rifProAmount,
      },
      {
        mocFeeDistributor,
        rocFeeDistributor,
        coiner,
        mocInrate,
        tasksRunner,
        rifUsdCoinPair,
        docToRifPriceProvider,
        coldWallet,
      },
      legacyBuffers,
      legacyReverseAuctions,
      deprecatedTasks,
      newTasks,
    ],
    {
      after: [handOffMocDistributor, handOffRocDistributor],
    },
  );

  return {
    interimGovernor,
    feeDistributorImplementation,
    mocFeeDistributorProxy,
    mocFeeDistributor,
    rocFeeDistributorProxy,
    rocFeeDistributor,
    docToRifPriceProvider,
    mocTaskIngest,
    mocTaskSwapRbtcToMoc,
    mocTaskSwapMocToRbtc,
    rocTaskIngest,
    rocTaskSwapRbtcToMoc,
    rocTaskSwapRifToMoc,
    rocTaskSwapMocToRif,
    rocTaskSwapDocToMoc,
    rocTaskSwapMocToDoc,
    rocTaskSwapDocToRif,
    rocGovernanceMigrationChanger,
  };
});

export default batchModule(RocGovernanceMigrationChangerModule);
