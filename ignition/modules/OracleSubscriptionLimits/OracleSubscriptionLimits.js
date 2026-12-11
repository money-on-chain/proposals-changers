import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { batchModule } from "ignition-utils";

const OracleSubscriptionLimitsModule = buildModule("OracleSubscriptionLimitsModule", (m) => {
  const oracleManagerProxy = m.getParameter("oracleManagerProxy");
  const btcUsdCoinPair = m.getParameter("btcUsdCoinPair");
  const rifUsdCoinPair = m.getParameter("rifUsdCoinPair");
  const tasksRunner = m.getParameter("tasksRunner");
  const upgradeDelegatorOracle = m.getParameter("upgradeDelegatorOracle");

  const minCPSubscriptionStake = m.getParameter("minCPSubscriptionStake");
  const maxEligibleOracles = m.getParameter("maxEligibleOracles");
  const maxSubscribedOraclesPerRound = m.getParameter("maxSubscribedOraclesPerRound");
  const maxMissedSigRounds = m.getParameter("maxMissedSigRounds");
  const initialEligibleOracles = m.getParameter("initialEligibleOracles", []);

  const oracleManagerImplementation = m.contract("DeployableOracleManager", [], {
    id: "OracleManagerImplementation",
  });
  const coinPairPriceImplementation = m.contract(
    "@moc/oracles/contracts/CoinPairPrice.sol:CoinPairPrice",
    [],
    {
      id: "CoinPairPriceImplementation",
    },
  );
  const tasksRunnerImplementation = m.contract(
    "@moc/oracles/contracts/TasksRunner.sol:TasksRunner",
    [],
    {
      id: "TasksRunnerImplementation",
    },
  );

  const changer = m.contract("OracleSubscriptionLimits", [
    oracleManagerProxy,
    btcUsdCoinPair,
    rifUsdCoinPair,
    tasksRunner,
    upgradeDelegatorOracle,
    oracleManagerImplementation,
    coinPairPriceImplementation,
    tasksRunnerImplementation,
    minCPSubscriptionStake,
    maxEligibleOracles,
    maxSubscribedOraclesPerRound,
    maxMissedSigRounds,
    initialEligibleOracles,
  ]);

  return {
    oracleManagerImplementation,
    coinPairPriceImplementation,
    tasksRunnerImplementation,
    changer,
  };
});

export default batchModule(OracleSubscriptionLimitsModule);
