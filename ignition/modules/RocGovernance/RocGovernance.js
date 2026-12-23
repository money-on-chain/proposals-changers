import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { batchModule } from "ignition-utils";

const MOC_TOKEN = "0x4bd5e7ff929fdd1ba62a33f76e0f40e97bb35e8bf126c0d9d91ce5c69a4bc521";
const MOC_DELAY_MACHINE = "0x66b60892ff6e7f0da16db27046f5960fdfd6bce5c3c8c21d56ccca3236a6281b";
const MOC_STAKING_MACHINE = "0x3c557531fea67120f21bc7711270a96f1b8cff3dfe3dd798a8a9f09ce9b77972";
const MOC_VOTING_MACHINE = "0xc0ded27704f62d8726fdbd83648113d9fd8cf32c09f80523d2ba523e0bbd5ba4";
const MOC_UPGRADE_DELEGATOR = "0x631bcbb9b033f9c8d13c32cf6e60827348d77b91b58c295e87745219242cca22";
const ORACLE_MANAGER_ADDR = "0x16986f74674f2ed21d50b6e74e6b12bb323ff4f72364542fd5de5104f3cc3ca9";
const SUPPORTERS_ADDR = "0xe4f979504d2a7a24557a15195eb83131e7c4a66d33900454705435aa5a6ee086";
const MIN_STAKE = "0x580be8e098dd1016787d59c2a534bf9df9ec679a29de4c8f92dc3807f7d7d54d";
const PRE_VOTE_EXPIRATION = "0x62f5dbf0c17b0df83487409f747ad2eeca5fd54c140ca59b32cf39d6f6eaf916";
const MAX_PRE_PROPOSALS = "0xc32b9cbc59039d297e670e7c196424308c90ba4a437fa7ccd008498c934e7dbf";
const PRE_VOTE_MIN_PCT_TO_WIN =
  "0x0a1b21dfd7e4f3741529cf579e2731e847d81bbf13a82d0eba6910d7ac4c1c0a";
const VOTE_MIN_PCT_TO_VETO = "0xfb2d33acd65c36f68a15f8fe41cb8c0dd1eda164ffa87c6882e685ccb1c1adfb";
const VOTE_MIN_PCT_FOR_QUORUM =
  "0xde1ede48948567c43c504b761af8cd6af5363fafeceb1239b3083955d809714f";
const VOTE_MIN_PCT_TO_ACCEPT = "0x99f83ee0c57b325f3deafb536d55596743ff112c6ac0d853d5f4f89b75dec045";
const PCT_PRECISION = "0x73ee596441ef88c207a7a9147d62f59186b4991555e37b7ce9c801f9539d1050";
const VOTING_TIME_DELTA = "0xb43ee0a5ee6dcc7115ce824e4e353526ad6e479afa4daeb78451070de942de36";
const ACCEPTED_STEP_PRIORITY_TIME_DELTA =
  "0x966841a4b245a1fdec6244a638f8c320312779e88c67bc05fde78d6c98c5a9aa";

const MOC_TOKEN_ARTIFACT = "@moc/periphery/contracts/MocToken.sol:MocToken";
const INTERIM_GOVERNOR_ARTIFACT =
  "@moc/main/contracts/governance/InterimGovernor.sol:InterimGovernor";
const GOVERNOR_ARTIFACT = "@moc/voting/contracts/moc-governance/Governance/Governor.sol:Governor";
const UPGRADE_DELEGATOR_ARTIFACT =
  "@moc/voting/contracts/moc-governance/Upgradeability/UpgradeDelegator.sol:UpgradeDelegator";
const REGISTRY_ARTIFACT = "@moc/voting/contracts/GovernedRegistry.sol:GovernedRegistry";
const VOTING_MACHINE_ARTIFACT = "@moc/voting/contracts/VotingMachine.sol:VotingMachine";
const SUPPORTERS_ARTIFACT = "@moc/oracles/contracts/Supporters.sol:Supporters";
const ORACLE_MANAGER_ARTIFACT = "@moc/oracles/contracts/OracleManager.sol:OracleManager";
const DELAY_MACHINE_ARTIFACT = "@moc/oracles/contracts/DelayMachine.sol:DelayMachine";
const STAKING_ARTIFACT = "@moc/oracles/contracts/Staking.sol:Staking";
const PROXY_ADMIN_ARTIFACT = "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol:ProxyAdmin";
const ADMIN_PROXY_ARTIFACT =
  "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol:TransparentUpgradeableProxy";

const RocGovernanceModule = buildModule("RocGovernance", (m) => {
  const deployer = m.getAccount(0);
  const initialRecipient = m.getParameter("initialRecipient");
  const totalCirculation = m.getParameter("totalCirculation");
  const supportersPeriodInBlocks = m.getParameter("supportersPeriodInBlocks");
  const minCpSubscriptionStake = m.getParameter("minCpSubscriptionStake");
  const maxEligibleOracles = m.getParameter("maxEligibleOracles");
  const withdrawLockTime = m.getParameter("withdrawLockTime");

  const minStake = m.getParameter("minStake");
  const preVoteExpirationTimeDelta = m.getParameter("preVoteExpirationTimeDelta");
  const maxPreProposals = m.getParameter("maxPreProposals");
  const preVoteMinPctToWin = m.getParameter("preVoteMinPctToWin");
  const voteMinPctToVeto = m.getParameter("voteMinPctToVeto");
  const voteMinPctForQuorum = m.getParameter("voteMinPctForQuorum");
  const voteMinPctToAccept = m.getParameter("voteMinPctToAccept");
  const pctPrecision = m.getParameter("pctPrecision");
  const votingTimeDelta = m.getParameter("votingTimeDelta");
  const acceptedStepPriorityTimeDelta = m.getParameter("acceptedStepPriorityTimeDelta");

  const rocToken = m.contract(MOC_TOKEN_ARTIFACT, ["ROC", "ROC", totalCirculation], {
    id: "RocToken",
  });
  const mintRoc = m.call(rocToken, "mint", [deployer, totalCirculation], {
    id: "MintCompleteRocSupply",
  });
  const distributeRoc = m.call(rocToken, "transfer", [initialRecipient, totalCirculation], {
    id: "TransferCompleteRocSupply",
    after: [mintRoc],
  });
  const renounceRocMintAuthority = m.call(rocToken, "renounceOwnership", [], {
    id: "RenounceRocMintAuthority",
    after: [distributeRoc],
  });

  const interimGovernor = m.contract(INTERIM_GOVERNOR_ARTIFACT, [], { id: "RocInterimGovernor" });
  const rocProxyAdmin = m.contract(PROXY_ADMIN_ARTIFACT, [], { id: "RocProxyAdmin" });

  const rocGovernorImplementation = m.contract(GOVERNOR_ARTIFACT, [], {
    id: "RocGovernorImplementation",
  });
  const governorInitData = m.encodeFunctionCall(rocGovernorImplementation, "initialize(address)", [
    deployer,
  ]);
  const rocGovernorProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocGovernorImplementation, rocProxyAdmin, governorInitData],
    { id: "RocGovernorProxy" },
  );
  const rocGovernor = m.contractAt(GOVERNOR_ARTIFACT, rocGovernorProxy, { id: "RocGovernor" });

  const rocUpgradeDelegatorImplementation = m.contract(UPGRADE_DELEGATOR_ARTIFACT, [], {
    id: "RocUpgradeDelegatorImplementation",
  });
  const upgradeDelegatorInitData = m.encodeFunctionCall(
    rocUpgradeDelegatorImplementation,
    "initialize",
    [rocGovernor, rocProxyAdmin],
  );
  const rocUpgradeDelegatorProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocUpgradeDelegatorImplementation, rocProxyAdmin, upgradeDelegatorInitData],
    { id: "RocUpgradeDelegatorProxy" },
  );
  const rocUpgradeDelegator = m.contractAt(UPGRADE_DELEGATOR_ARTIFACT, rocUpgradeDelegatorProxy, {
    id: "RocUpgradeDelegator",
  });

  const rocGovernedRegistryImplementation = m.contract(REGISTRY_ARTIFACT, [], {
    id: "RocGovernedRegistryImplementation",
  });
  const registryInitData = m.encodeFunctionCall(rocGovernedRegistryImplementation, "initialize", [
    interimGovernor,
  ]);
  const rocGovernedRegistryProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocGovernedRegistryImplementation, rocProxyAdmin, registryInitData],
    { id: "RocGovernedRegistryProxy" },
  );
  const rocGovernedRegistry = m.contractAt(REGISTRY_ARTIFACT, rocGovernedRegistryProxy, {
    id: "RocGovernedRegistry",
  });

  const rocSupportersImplementation = m.contract(SUPPORTERS_ARTIFACT, [], {
    id: "RocSupportersImplementation",
  });
  const rocOracleManagerImplementation = m.contract(ORACLE_MANAGER_ARTIFACT, [], {
    id: "RocOracleManagerImplementation",
  });
  const rocDelayMachineImplementation = m.contract(DELAY_MACHINE_ARTIFACT, [], {
    id: "RocDelayMachineImplementation",
  });
  const rocStakingMachineImplementation = m.contract(STAKING_ARTIFACT, [], {
    id: "RocStakingMachineImplementation",
  });

  const rocVotingMachineImplementation = m.contract(VOTING_MACHINE_ARTIFACT, [], {
    id: "RocVotingMachineImplementation",
  });
  const votingMachineInitData = m.encodeFunctionCall(rocVotingMachineImplementation, "initialize", [
    rocGovernor,
    rocGovernor,
    rocGovernedRegistry,
  ]);
  const rocVotingMachineProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocVotingMachineImplementation, rocProxyAdmin, votingMachineInitData],
    { id: "RocVotingMachineProxy" },
  );
  const rocVotingMachine = m.contractAt(VOTING_MACHINE_ARTIFACT, rocVotingMachineProxy, {
    id: "RocVotingMachine",
  });

  // The legacy contracts reference each other, so their initializer calldata cannot be
  // constructed until every proxy address is known. Keep the proxies inert until each
  // real implementation is installed and initialized atomically through ProxyAdmin.
  const rocProxyInitializationGuard = m.contract("RocProxyInitializationGuard");
  const emptyInitData = "0x";
  const rocSupportersProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocProxyInitializationGuard, rocProxyAdmin, emptyInitData],
    { id: "RocSupportersProxy" },
  );
  const rocOracleManagerProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocProxyInitializationGuard, rocProxyAdmin, emptyInitData],
    { id: "RocOracleManagerProxy" },
  );
  const rocDelayMachineProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocProxyInitializationGuard, rocProxyAdmin, emptyInitData],
    { id: "RocDelayMachineProxy" },
  );
  const rocStakingMachineProxy = m.contract(
    ADMIN_PROXY_ARTIFACT,
    [rocProxyInitializationGuard, rocProxyAdmin, emptyInitData],
    { id: "RocStakingMachineProxy" },
  );

  const rocSupporters = m.contractAt(SUPPORTERS_ARTIFACT, rocSupportersProxy, {
    id: "RocSupporters",
  });
  const rocOracleManager = m.contractAt(ORACLE_MANAGER_ARTIFACT, rocOracleManagerProxy, {
    id: "RocOracleManager",
  });
  const rocDelayMachine = m.contractAt(DELAY_MACHINE_ARTIFACT, rocDelayMachineProxy, {
    id: "RocDelayMachine",
  });
  const rocStakingMachine = m.contractAt(STAKING_ARTIFACT, rocStakingMachineProxy, {
    id: "RocStakingMachine",
  });

  const supportersInitData = m.encodeFunctionCall(rocSupportersImplementation, "initialize", [
    rocGovernor,
    [rocStakingMachine],
    rocToken,
    supportersPeriodInBlocks,
  ]);
  const initializeRocSupporters = m.call(
    rocProxyAdmin,
    "upgradeAndCall",
    [rocSupportersProxy, rocSupportersImplementation, supportersInitData],
    { id: "InitializeRocSupporters" },
  );
  const oracleManagerInitData = m.encodeFunctionCall(rocOracleManagerImplementation, "initialize", [
    interimGovernor,
    minCpSubscriptionStake,
    rocStakingMachine,
    [rocStakingMachine],
  ]);
  const initializeRocOracleManager = m.call(
    rocProxyAdmin,
    "upgradeAndCall",
    [rocOracleManagerProxy, rocOracleManagerImplementation, oracleManagerInitData],
    { id: "InitializeRocOracleManager" },
  );
  const setMaxEligibleOracles = m.call(
    rocOracleManager,
    "setMaxEligibleOracles",
    [maxEligibleOracles],
    {
      id: "SetMaxEligibleOracles",
      after: [initializeRocOracleManager],
    },
  );
  const handOffOracleManager = m.call(rocOracleManager, "changeIGovernor", [rocGovernor], {
    id: "HandOffOracleManagerToRocGovernor",
    after: [setMaxEligibleOracles],
  });
  const delayMachineInitData = m.encodeFunctionCall(rocDelayMachineImplementation, "initialize", [
    rocGovernor,
    rocToken,
    rocStakingMachine,
  ]);
  const initializeRocDelayMachine = m.call(
    rocProxyAdmin,
    "upgradeAndCall",
    [rocDelayMachineProxy, rocDelayMachineImplementation, delayMachineInitData],
    { id: "InitializeRocDelayMachine" },
  );
  const stakingInitData = m.encodeFunctionCall(rocStakingMachineImplementation, "initialize", [
    rocGovernor,
    rocSupporters,
    rocOracleManager,
    rocDelayMachine,
    [rocVotingMachine],
    withdrawLockTime,
  ]);
  const initializeRocStakingMachine = m.call(
    rocProxyAdmin,
    "upgradeAndCall",
    [rocStakingMachineProxy, rocStakingMachineImplementation, stakingInitData],
    {
      id: "InitializeRocStakingMachine",
      after: [initializeRocSupporters],
    },
  );

  const registryCalls = [
    m.call(rocGovernedRegistry, "setAddress", [MOC_TOKEN, rocToken], { id: "SetRocToken" }),
    m.call(rocGovernedRegistry, "setAddress", [MOC_DELAY_MACHINE, rocDelayMachine], {
      id: "SetRocDelayMachine",
    }),
    m.call(rocGovernedRegistry, "setAddress", [MOC_STAKING_MACHINE, rocStakingMachine], {
      id: "SetRocStakingMachine",
    }),
    m.call(rocGovernedRegistry, "setAddress", [MOC_VOTING_MACHINE, rocVotingMachine], {
      id: "SetRocVotingMachine",
    }),
    m.call(rocGovernedRegistry, "setAddress", [MOC_UPGRADE_DELEGATOR, rocUpgradeDelegator], {
      id: "SetRocUpgradeDelegator",
    }),
    m.call(rocGovernedRegistry, "setAddress", [ORACLE_MANAGER_ADDR, rocOracleManager], {
      id: "SetRocOracleManager",
    }),
    m.call(rocGovernedRegistry, "setAddress", [SUPPORTERS_ADDR, rocSupporters], {
      id: "SetRocSupporters",
    }),
    m.call(rocGovernedRegistry, "setUint", [MIN_STAKE, minStake], { id: "SetMinStake" }),
    m.call(rocGovernedRegistry, "setUint", [PRE_VOTE_EXPIRATION, preVoteExpirationTimeDelta], {
      id: "SetPreVoteExpirationTimeDelta",
    }),
    m.call(rocGovernedRegistry, "setUint", [MAX_PRE_PROPOSALS, maxPreProposals], {
      id: "SetMaxPreProposals",
    }),
    m.call(rocGovernedRegistry, "setUint", [PRE_VOTE_MIN_PCT_TO_WIN, preVoteMinPctToWin], {
      id: "SetPreVoteMinPctToWin",
    }),
    m.call(rocGovernedRegistry, "setUint", [VOTE_MIN_PCT_TO_VETO, voteMinPctToVeto], {
      id: "SetVoteMinPctToVeto",
    }),
    m.call(rocGovernedRegistry, "setUint", [VOTE_MIN_PCT_FOR_QUORUM, voteMinPctForQuorum], {
      id: "SetVoteMinPctForQuorum",
    }),
    m.call(rocGovernedRegistry, "setUint", [VOTE_MIN_PCT_TO_ACCEPT, voteMinPctToAccept], {
      id: "SetVoteMinPctToAccept",
    }),
    m.call(rocGovernedRegistry, "setUint", [PCT_PRECISION, pctPrecision], {
      id: "SetPctPrecision",
    }),
    m.call(rocGovernedRegistry, "setUint", [VOTING_TIME_DELTA, votingTimeDelta], {
      id: "SetVotingTimeDelta",
    }),
    m.call(
      rocGovernedRegistry,
      "setUint",
      [ACCEPTED_STEP_PRIORITY_TIME_DELTA, acceptedStepPriorityTimeDelta],
      {
        id: "SetAcceptedStepPriorityTimeDelta",
      },
    ),
  ];

  const handOffRegistry = m.call(rocGovernedRegistry, "changeIGovernor", [rocGovernor], {
    id: "HandOffRegistryToRocGovernor",
    after: registryCalls,
  });
  const handOffGovernor = m.call(rocGovernor, "transferOwnership", [rocVotingMachine], {
    id: "HandOffRocGovernorToVotingMachine",
    after: [handOffRegistry, handOffOracleManager, renounceRocMintAuthority],
  });
  m.call(rocProxyAdmin, "transferOwnership", [rocUpgradeDelegator], {
    id: "HandOffRocProxyAdminToUpgradeDelegator",
    after: [
      handOffGovernor,
      initializeRocSupporters,
      initializeRocOracleManager,
      initializeRocDelayMachine,
      initializeRocStakingMachine,
    ],
  });

  return {
    rocToken,
    rocGovernorImplementation,
    rocGovernorProxy,
    rocGovernor,
    rocProxyAdmin,
    rocUpgradeDelegatorImplementation,
    rocUpgradeDelegatorProxy,
    rocUpgradeDelegator,
    rocGovernedRegistryImplementation,
    rocGovernedRegistryProxy,
    rocGovernedRegistry,
    rocProxyInitializationGuard,
    rocSupportersImplementation,
    rocSupporters,
    rocOracleManagerImplementation,
    rocOracleManager,
    rocDelayMachineImplementation,
    rocDelayMachine,
    rocStakingMachineImplementation,
    rocStakingMachine,
    rocVotingMachineImplementation,
    rocVotingMachineProxy,
    rocVotingMachine,
  };
});

export default batchModule(RocGovernanceModule);
