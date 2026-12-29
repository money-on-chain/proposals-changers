import { readFileSync } from "node:fs";
import { expect } from "chai";
import hre from "hardhat";
import RocGovernanceModule from "../ignition/modules/RocGovernance/RocGovernance.js";
import RocGovernanceMigrationChangerModule from "../ignition/modules/RocGovernanceMigrationChanger/RocGovernanceMigrationChanger.js";

const mainnetGovernanceParameters = JSON.parse(
  readFileSync(
    new URL("../ignition/modules/RocGovernance/parameters/rskMainnet.json", import.meta.url),
    "utf8",
  ),
);
const mainnetMigrationParameters = JSON.parse(
  readFileSync(
    new URL(
      "../ignition/modules/RocGovernanceMigrationChanger/parameters/rskMainnet.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

const MAINNET_GOVERNANCE_PARAMETERS = mainnetGovernanceParameters.RocGovernance;
const MAINNET_MIGRATION_PARAMETERS = mainnetMigrationParameters.RocGovernanceMigrationChanger;

const MOC_TOKEN = "0x4bd5e7ff929fdd1ba62a33f76e0f40e97bb35e8bf126c0d9d91ce5c69a4bc521";
const MOC_DELAY_MACHINE = "0x66b60892ff6e7f0da16db27046f5960fdfd6bce5c3c8c21d56ccca3236a6281b";
const MOC_STAKING_MACHINE = "0x3c557531fea67120f21bc7711270a96f1b8cff3dfe3dd798a8a9f09ce9b77972";
const MOC_VOTING_MACHINE = "0xc0ded27704f62d8726fdbd83648113d9fd8cf32c09f80523d2ba523e0bbd5ba4";
const ORACLE_MANAGER_ADDR = "0x16986f74674f2ed21d50b6e74e6b12bb323ff4f72364542fd5de5104f3cc3ca9";
const SUPPORTERS_ADDR = "0xe4f979504d2a7a24557a15195eb83131e7c4a66d33900454705435aa5a6ee086";

const KNOWN_RIF_HOLDER = "0x323f6117A256E8f697Ac8d2816eb71e9B7134809";

const ROC_TARGETS = {
  mocMultiCollateralGuard: MAINNET_MIGRATION_PARAMETERS.mocMultiCollateralGuard,
  rifBucket: "0xA27024Ed70035E46dba712609fc2Afa1c97aA36A",
  docBucket: "0x697535055Aa7AfD2C280523C7B062b1F05284661",
  rifQueue: "0x47f5014115d3bb29B20b5168Ee75050D6f8c3Bf1",
  docQueue: "0x2BBCBC2CD2F2655d5A4306637c46Bcf2E6D859f6",
  usdRifToken: "0x3A15461d8aE0F0Fb5Fa2629e9DA7D66A794a6e37",
  docProToken: "0x6D46472D6c147970706eA41Db9CAAB79da9262c2",
  rifProToken: "0x7350DbA61B7e33449eb10c6414dabD6DAeC098A9",
  mocVendors: "0x5F69df7e853686a794c13be029FF228642C07012",
};

const EXCLUDED_GOVERNANCE_TARGETS = {
  rifCommissionSplitterV2: "0x9C66296938d849802fFa879A20fdC11B58C55851",
  rifCommissionSplitterV3: "0x6C22ff31fbdF725d30F206efFF9f8a2a11fAf948",
  docCommissionSplitterV2: "0xfc5E1B8468327B60cA1C6e32672249De9a10FfDc",
  rifProRewardsBuffer: "0x09A84d61c1A10f1D5fb3267DFb00D16ca0DaCC30",
  rocrRewardsBuffer: "0x9Ea22Ca83dD42A4b8E4C797bBcd6dFE4413EE8F8",
  rifToMocRocRewardsReverseAuction: "0x323f6117A256E8f697Ac8d2816eb71e9B7134809",
  mocToRifRifBucketReverseAuction: "0xd3D1aFc638cEF2C55D2Ee33e0C355972f11Be065",
  docToMocRocRewardsReverseAuction: "0x883e3433c236Abd3c301FFc9B59EA478C0C21c9a",
  mocToDocDocBucketReverseAuction: "0x3EB689a01c4e8ccaC7c72097104FF37Ccf907bBE",
};

const GOVERNED_ABI = ["function governor() view returns (address)"];
const GOVERNOR_ABI = [
  "function owner() view returns (address)",
  "function executeChange(address changeContract)",
];
const MOC_VENDORS_ABI = ["function maxMarkup() view returns (uint256)"];
const ERC20_ABI = [
  "function balanceOf(address account) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
];

const runE2E = process.env.RUN_FORK_TESTS === "true";

(runE2E ? describe : describe.skip)(
  "RocGovernance + RocGovernanceMigrationChanger E2E fork",
  function () {
    this.timeout(180_000);
    let ethers;
    let ignition;
    let networkHelpers;

    before(async () => {
      const connection = await hre.network.create();
      ({ ethers, ignition, networkHelpers } = connection);
    });

    function migrationTargets() {
      return Object.values(ROC_TARGETS);
    }

    async function e2eFixture() {
      const [deployer] = await ethers.getSigners();
      const oldGovernorAddress = ethers.getAddress(
        MAINNET_MIGRATION_PARAMETERS.expectedOldGovernor,
      );
      const rifProSourceAddress = ethers.getAddress(MAINNET_MIGRATION_PARAMETERS.rifProSource);
      const rifProRecipientAddress = ethers.getAddress(
        MAINNET_MIGRATION_PARAMETERS.rifProRecipient,
      );
      const rifProAmount = BigInt(MAINNET_MIGRATION_PARAMETERS.rifProAmount);

      for (const target of Object.values(ROC_TARGETS)) {
        const contract = new ethers.Contract(target, GOVERNED_ABI, ethers.provider);
        expect(ethers.getAddress(await contract.governor())).to.equal(oldGovernorAddress);
      }

      // Snapshot live oracle prices at the fork block before Ignition mines ~55 local blocks.
      const priceProviderAbi = ["function peek() view returns (bytes32, bool)"];
      const bucketPriceAbi = ["function pegContainer(uint256) view returns (uint256, address)"];
      const [, rifUsdPriceProvider] = await new ethers.Contract(
        ROC_TARGETS.rifBucket,
        bucketPriceAbi,
        ethers.provider,
      ).pegContainer(0);
      const [, docUsdPriceProvider] = await new ethers.Contract(
        ROC_TARGETS.docBucket,
        bucketPriceAbi,
        ethers.provider,
      ).pegContainer(0);
      const [rifUsdPrice, rifUsdValid] = await new ethers.Contract(
        rifUsdPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek({ from: ROC_TARGETS.rifBucket });
      const [docUsdPrice, docUsdValid] = await new ethers.Contract(
        docUsdPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek({ from: ROC_TARGETS.docBucket });
      const [rifToMocPrice, rifToMocValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.rifToMocPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek();
      const [docToMocPrice, docToMocValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.docToMocPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek();
      const [mocToRbtcPrice, mocToRbtcValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.mocToRbtcPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek();
      const [mocToRifPrice, mocToRifValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.mocToRifPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek();
      const [mocToDocPrice, mocToDocValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.mocToDocPriceProvider,
        priceProviderAbi,
        ethers.provider,
      ).peek();
      const mocV1ConnectorAddr = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.mocV1Protocol,
        ["function connector() view returns (address)"],
        ethers.provider,
      ).connector();
      const mocStateAddr = await new ethers.Contract(
        mocV1ConnectorAddr,
        ["function mocState() view returns (address)"],
        ethers.provider,
      ).mocState();
      const btcPriceProviderAddr = await new ethers.Contract(
        mocStateAddr,
        ["function getBtcPriceProvider() view returns (address)"],
        ethers.provider,
      ).getBtcPriceProvider();
      const btcUsdCoinPairWhitelisted = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair,
        ["function getPricePeekWhitelistAtIndex(uint256) view returns (address)"],
        ethers.provider,
      ).getPricePeekWhitelistAtIndex(0);
      const [btcUsdPrice, btcUsdValid] = await new ethers.Contract(
        MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair,
        priceProviderAbi,
        ethers.provider,
      ).peek({ from: btcUsdCoinPairWhitelisted });
      expect(rifUsdValid).to.equal(true);
      expect(docUsdValid).to.equal(true);
      expect(rifToMocValid).to.equal(true);
      expect(docToMocValid).to.equal(true);
      expect(mocToRbtcValid).to.equal(true);
      expect(mocToRifValid).to.equal(true);
      expect(mocToDocValid).to.equal(true);
      expect(btcUsdValid).to.equal(true);

      // 1. Deploy complete ROC governance stack through the real Ignition module
      const governance = await ignition.deploy(RocGovernanceModule, {
        parameters: {
          RocGovernance: MAINNET_GOVERNANCE_PARAMETERS,
        },
      });

      const initialRecipientAddress = ethers.getAddress(
        MAINNET_GOVERNANCE_PARAMETERS.initialRecipient,
      );
      await networkHelpers.impersonateAccount(initialRecipientAddress);
      await networkHelpers.setBalance(initialRecipientAddress, ethers.parseEther("10"));
      const initialRecipientSigner = await ethers.getSigner(initialRecipientAddress);

      const initialRecipient = {
        address: initialRecipientAddress,
        signer: initialRecipientSigner,
        rocToken: governance.rocToken.connect(initialRecipientSigner),
        rocStakingMachine: governance.rocStakingMachine.connect(initialRecipientSigner),
        rocVotingMachine: governance.rocVotingMachine.connect(initialRecipientSigner),
      };

      // 2. Fund rifProSource with real mainnet RIFPRO via rifBucket (which holds MINTER_ROLE)
      const rifPro = await ethers.getContractAt(
        "@moc/main/contracts/tokens/MocRC20.sol:MocRC20",
        ROC_TARGETS.rifProToken,
      );
      await networkHelpers.impersonateAccount(ROC_TARGETS.rifBucket);
      await networkHelpers.setBalance(ROC_TARGETS.rifBucket, ethers.parseEther("10"));
      const rifBucketSigner = await ethers.getSigner(ROC_TARGETS.rifBucket);
      await rifPro.connect(rifBucketSigner).mint(rifProSourceAddress, rifProAmount);

      await networkHelpers.impersonateAccount(rifProSourceAddress);
      await networkHelpers.setBalance(rifProSourceAddress, ethers.parseEther("10"));
      const rifProSourceSigner = await ethers.getSigner(rifProSourceAddress);
      const rifProSource = {
        address: rifProSourceAddress,
        signer: rifProSourceSigner,
        rifPro: rifPro.connect(rifProSourceSigner),
      };

      // 3. Deploy RocGovernanceMigrationChanger through the real Ignition module
      const changerDeployment = await ignition.deploy(RocGovernanceMigrationChangerModule, {
        parameters: {
          RocGovernanceMigrationChanger: {
            ...MAINNET_MIGRATION_PARAMETERS,
            newGovernor: governance.rocGovernor.target,
            expectedNewGovernorOwner: governance.rocVotingMachine.target,
          },
        },
      });
      const changer = changerDeployment.rocGovernanceMigrationChanger;
      const mocFeeDistributor = changerDeployment.mocFeeDistributor;
      const rocFeeDistributor = changerDeployment.rocFeeDistributor;
      const mocTaskIngest = changerDeployment.mocTaskIngest;
      const rocTaskIngest = changerDeployment.rocTaskIngest;
      const newTasks = [
        changerDeployment.mocTaskIngest.target,
        changerDeployment.mocTaskSwapRbtcToMoc.target,
        changerDeployment.mocTaskSwapMocToRbtc.target,
        changerDeployment.rocTaskIngest.target,
        changerDeployment.rocTaskSwapRbtcToMoc.target,
        changerDeployment.rocTaskSwapRifToMoc.target,
        changerDeployment.rocTaskSwapMocToRif.target,
        changerDeployment.rocTaskSwapDocToMoc.target,
        changerDeployment.rocTaskSwapMocToDoc.target,
        changerDeployment.rocTaskSwapDocToRif.target,
      ];

      const oldGovernor = new ethers.Contract(oldGovernorAddress, GOVERNOR_ABI, ethers.provider);
      const oldGovernorOwnerAddress = ethers.getAddress(await oldGovernor.owner());

      return {
        changer,
        deployer,
        governance,
        initialRecipient,
        mocFeeDistributor,
        mocTaskIngest,
        mocTaskSwapRbtcToMoc: changerDeployment.mocTaskSwapRbtcToMoc,
        mocTaskSwapMocToRbtc: changerDeployment.mocTaskSwapMocToRbtc,
        docToRifPriceProvider: changerDeployment.docToRifPriceProvider,
        newTasks,
        oldGovernorAddress,
        oldGovernorOwnerAddress,
        oracleSnapshots: [
          { address: rifUsdPriceProvider, price: rifUsdPrice },
          { address: docUsdPriceProvider, price: docUsdPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.rifToMocPriceProvider, price: rifToMocPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.docToMocPriceProvider, price: docToMocPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.mocToRbtcPriceProvider, price: mocToRbtcPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.mocToRifPriceProvider, price: mocToRifPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.mocToDocPriceProvider, price: mocToDocPrice },
          { address: MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair, price: btcUsdPrice },
          { address: btcPriceProviderAddr, price: btcUsdPrice },
        ],
        rifPro,
        rifProAmount,
        rifProRecipientAddress,
        rifProSource,
        rocFeeDistributor,
        rocTaskIngest,
        rocTaskSwapRbtcToMoc: changerDeployment.rocTaskSwapRbtcToMoc,
        rocTaskSwapRifToMoc: changerDeployment.rocTaskSwapRifToMoc,
        rocTaskSwapMocToRif: changerDeployment.rocTaskSwapMocToRif,
        rocTaskSwapDocToMoc: changerDeployment.rocTaskSwapDocToMoc,
        rocTaskSwapMocToDoc: changerDeployment.rocTaskSwapMocToDoc,
        rocTaskSwapDocToRif: changerDeployment.rocTaskSwapDocToRif,
        totalCirculation: BigInt(MAINNET_GOVERNANCE_PARAMETERS.totalCirculation),
      };
    }

    async function executeFromOldGovernor(fixture, changeContractAddress) {
      await networkHelpers.impersonateAccount(fixture.oldGovernorOwnerAddress);
      await networkHelpers.setBalance(fixture.oldGovernorOwnerAddress, ethers.parseEther("10"));
      const ownerSigner = await ethers.getSigner(fixture.oldGovernorOwnerAddress);
      const oldGovernor = new ethers.Contract(
        fixture.oldGovernorAddress,
        GOVERNOR_ABI,
        ownerSigner,
      );
      return oldGovernor.executeChange(changeContractAddress);
    }

    async function executeMigration(fixture) {
      await fixture.rifProSource.rifPro.approve(fixture.changer.target, fixture.rifProAmount);
      return executeFromOldGovernor(fixture, fixture.changer.target);
    }

    async function executeRocVote(fixture, changerAddress) {
      const { governance, initialRecipient, totalCirculation } = fixture;
      const preVoteStake = totalCirculation / 10n;
      const additionalVoteStake = totalCirculation / 5n;

      await initialRecipient.rocToken.approve(
        governance.rocStakingMachine.target,
        preVoteStake + additionalVoteStake,
      );
      await initialRecipient.rocStakingMachine.deposit(preVoteStake);

      await initialRecipient.rocVotingMachine.preVote(changerAddress);
      await networkHelpers.time.increase(
        Number(MAINNET_GOVERNANCE_PARAMETERS.preVoteExpirationTimeDelta) + 1,
      );
      await initialRecipient.rocVotingMachine.preVoteStep();
      expect(await governance.rocVotingMachine.getState()).to.equal(1n);

      await initialRecipient.rocStakingMachine.deposit(additionalVoteStake);
      await initialRecipient.rocVotingMachine.vote(true);
      await networkHelpers.time.increase(Number(MAINNET_GOVERNANCE_PARAMETERS.votingTimeDelta) + 1);
      await initialRecipient.rocVotingMachine.voteStep();
      expect(await governance.rocVotingMachine.getState()).to.equal(2n);

      await initialRecipient.rocVotingMachine.acceptedStep();
      expect(await governance.rocVotingMachine.getState()).to.equal(0n);
    }

    async function assertAllGovernors(expectedGovernor) {
      for (const target of migrationTargets()) {
        const contract = new ethers.Contract(target, GOVERNED_ABI, ethers.provider);
        expect(ethers.getAddress(await contract.governor())).to.equal(
          ethers.getAddress(expectedGovernor),
        );
      }
    }

    async function assertExcludedGovernorsUnchanged(oldGovernorAddress) {
      for (const target of Object.values(EXCLUDED_GOVERNANCE_TARGETS)) {
        const contract = new ethers.Contract(target, GOVERNED_ABI, ethers.provider);
        expect(ethers.getAddress(await contract.governor())).to.equal(oldGovernorAddress);
      }
    }

    describe("RocGovernance Ignition deployment", () => {
      it("deploys the final ownership graph and the empty legacy oracle stack", async () => {
        const { deployer, governance, initialRecipient, totalCirculation } =
          await networkHelpers.loadFixture(e2eFixture);

        expect(await governance.rocToken.totalSupply()).to.equal(totalCirculation);
        expect(await governance.rocToken.balanceOf(initialRecipient.address)).to.equal(
          totalCirculation,
        );
        expect(await governance.rocToken.balanceOf(deployer.address)).to.equal(0n);
        expect(await governance.rocToken.owner()).to.equal(ethers.ZeroAddress);
        expect(await governance.rocGovernor.owner()).to.equal(governance.rocVotingMachine.target);
        expect(await governance.rocProxyAdmin.owner()).to.equal(
          governance.rocUpgradeDelegator.target,
        );
        expect(await governance.rocUpgradeDelegator.proxyAdmin()).to.equal(
          governance.rocProxyAdmin.target,
        );
        expect(await governance.rocVotingMachine.controlledGovernor()).to.equal(
          governance.rocGovernor.target,
        );
        expect(await governance.rocVotingMachine.registry()).to.equal(
          governance.rocGovernedRegistry.target,
        );

        for (const governed of [
          governance.rocUpgradeDelegator,
          governance.rocGovernedRegistry,
          governance.rocSupporters,
          governance.rocOracleManager,
          governance.rocDelayMachine,
          governance.rocStakingMachine,
          governance.rocVotingMachine,
        ]) {
          expect(await governed.governor()).to.equal(governance.rocGovernor.target);
        }

        expect(
          await governance.rocProxyAdmin.getProxyImplementation(governance.rocSupporters.target),
        ).to.equal(governance.rocSupportersImplementation.target);
        expect(
          await governance.rocProxyAdmin.getProxyImplementation(governance.rocOracleManager.target),
        ).to.equal(governance.rocOracleManagerImplementation.target);
        expect(
          await governance.rocProxyAdmin.getProxyImplementation(governance.rocDelayMachine.target),
        ).to.equal(governance.rocDelayMachineImplementation.target);
        expect(
          await governance.rocProxyAdmin.getProxyImplementation(
            governance.rocStakingMachine.target,
          ),
        ).to.equal(governance.rocStakingMachineImplementation.target);

        expect(await governance.rocGovernedRegistry["getAddress(bytes32)"](MOC_TOKEN)).to.equal(
          governance.rocToken.target,
        );
        expect(
          await governance.rocGovernedRegistry["getAddress(bytes32)"](MOC_STAKING_MACHINE),
        ).to.equal(governance.rocStakingMachine.target);
        expect(
          await governance.rocGovernedRegistry["getAddress(bytes32)"](MOC_VOTING_MACHINE),
        ).to.equal(governance.rocVotingMachine.target);
        expect(
          await governance.rocGovernedRegistry["getAddress(bytes32)"](MOC_DELAY_MACHINE),
        ).to.equal(governance.rocDelayMachine.target);
        expect(
          await governance.rocGovernedRegistry["getAddress(bytes32)"](ORACLE_MANAGER_ADDR),
        ).to.equal(governance.rocOracleManager.target);
        expect(
          await governance.rocGovernedRegistry["getAddress(bytes32)"](SUPPORTERS_ADDR),
        ).to.equal(governance.rocSupporters.target);

        expect(await governance.rocStakingMachine.getMocToken()).to.equal(
          governance.rocToken.target,
        );
        expect(await governance.rocStakingMachine.getSupporters()).to.equal(
          governance.rocSupporters.target,
        );
        expect(await governance.rocStakingMachine.getOracleManager()).to.equal(
          governance.rocOracleManager.target,
        );
        expect(await governance.rocStakingMachine.getDelayMachine()).to.equal(
          governance.rocDelayMachine.target,
        );
        expect(await governance.rocOracleManager.getCoinPairCount()).to.equal(0n);
        expect(await governance.rocOracleManager.getMaxEligibleOracles()).to.equal(
          BigInt(MAINNET_GOVERNANCE_PARAMETERS.maxEligibleOracles),
        );
        expect(await governance.rocSupporters.getWhiteListLen()).to.equal(1n);
      });

      it("starts unfunded but keeps permissionless Supporters distributions enabled", async () => {
        const { governance, initialRecipient } = await networkHelpers.loadFixture(e2eFixture);
        const stake = ethers.parseEther("100");
        const earnings = ethers.parseEther("10");

        await initialRecipient.rocToken.approve(governance.rocStakingMachine.target, stake);
        await initialRecipient.rocStakingMachine.deposit(stake);
        expect(await governance.rocStakingMachine.getBalance(initialRecipient.address)).to.equal(
          stake,
        );
        const initialEarnings = await governance.rocSupporters.getEarningsInfo();
        expect(initialEarnings.map(BigInt)).to.deep.equal([0n, 0n, 0n]);

        await initialRecipient.rocToken.transfer(governance.rocSupporters.target, earnings);
        await governance.rocSupporters.distribute();
        const [scheduledEarnings] = await governance.rocSupporters.getEarningsInfo();
        expect(scheduledEarnings).to.equal(earnings);
      });

      it("routes unstaking through the legacy DelayMachine", async () => {
        const { governance, initialRecipient } = await networkHelpers.loadFixture(e2eFixture);
        const stake = ethers.parseEther("100");
        const withdrawal = ethers.parseEther("25");

        await initialRecipient.rocToken.approve(governance.rocStakingMachine.target, stake);
        await initialRecipient.rocStakingMachine.deposit(stake);
        await initialRecipient.rocStakingMachine.withdraw(withdrawal);

        const delayedBalance = await governance.rocDelayMachine.getBalance(
          initialRecipient.address,
        );
        const remainingStake = await governance.rocStakingMachine.getBalance(
          initialRecipient.address,
        );
        expect(delayedBalance <= withdrawal && withdrawal - delayedBalance <= 1n).to.equal(true);
        expect(delayedBalance + remainingStake).to.equal(stake);
      });

      it("prevents withdrawing vote-locked stake until the voting lock expires", async () => {
        const { governance, initialRecipient, totalCirculation } = await networkHelpers.loadFixture(
          e2eFixture,
        );
        const preVoteStake = totalCirculation / 10n;
        const voteStake = totalCirculation / 5n;
        const totalStake = preVoteStake + voteStake;
        const key = ethers.keccak256(ethers.toUtf8Bytes("ROC_VOTE_LOCK_TEST"));
        const RegistryChangerFactory = await ethers.getContractFactory(
          "RocGovernedRegistrySetUintChanger",
        );
        const registryChanger = await RegistryChangerFactory.deploy(
          governance.rocGovernedRegistry.target,
          key,
          1n,
        );

        await initialRecipient.rocToken.approve(governance.rocStakingMachine.target, totalStake);
        await initialRecipient.rocStakingMachine.deposit(preVoteStake);
        await initialRecipient.rocVotingMachine.preVote(registryChanger.target);
        await networkHelpers.time.increase(
          Number(MAINNET_GOVERNANCE_PARAMETERS.preVoteExpirationTimeDelta) + 1,
        );
        await governance.rocVotingMachine.preVoteStep();

        await initialRecipient.rocStakingMachine.deposit(voteStake);
        await initialRecipient.rocVotingMachine.vote(true);
        const [lockedAmount, lockedUntil] = await governance.rocStakingMachine.getLockingInfo(
          initialRecipient.address,
        );
        expect(lockedAmount).to.equal(totalStake);
        await expect(initialRecipient.rocStakingMachine.withdrawAll()).to.revert(ethers);

        await networkHelpers.time.increaseTo(lockedUntil + 1n);
        await governance.rocVotingMachine.voteStep();
        await initialRecipient.rocVotingMachine.acceptedStep();
        await initialRecipient.rocStakingMachine.withdrawAll();

        expect(await governance.rocStakingMachine.getBalance(initialRecipient.address)).to.equal(
          0n,
        );
        expect(await governance.rocDelayMachine.getBalance(initialRecipient.address)).to.equal(
          totalStake,
        );
      });

      it("changes its own governed registry through an accepted ROC vote", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const key = ethers.keccak256(ethers.toUtf8Bytes("ROC_SELF_GOVERNANCE_TEST"));
        const value = 123_456n;
        const RegistryChangerFactory = await ethers.getContractFactory(
          "RocGovernedRegistrySetUintChanger",
        );
        const registryChanger = await RegistryChangerFactory.deploy(
          fixture.governance.rocGovernedRegistry.target,
          key,
          value,
        );

        await executeRocVote(fixture, registryChanger.target);
        expect(await fixture.governance.rocGovernedRegistry.getUint(key)).to.equal(value);
      });
    });

    describe("RocGovernanceMigrationChanger execution and post-migration checks", () => {
      it("derives the migration targets from the collateral guard", async () => {
        const { changer } = await networkHelpers.loadFixture(e2eFixture);

        for (const [name, address] of Object.entries(ROC_TARGETS)) {
          expect(ethers.getAddress(await changer[name]())).to.equal(ethers.getAddress(address));
        }
      });

      it("migrates core RoC contracts, transfers RIFPRO to recipient, and leaves excluded contracts unchanged", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const {
          changer,
          governance,
          oldGovernorAddress,
          rifPro,
          rifProAmount,
          rifProRecipientAddress,
          rifProSource,
        } = fixture;

        const migrationTx = await executeMigration(fixture);
        await expect(migrationTx)
          .to.emit(changer, "RocGovernanceMigrated")
          .withArgs(
            oldGovernorAddress,
            governance.rocGovernor.target,
            rifProRecipientAddress,
            rifProAmount,
          );
        const receipt = await migrationTx.wait();
        expect(receipt.gasUsed).to.be.lessThan(6_800_000n);

        await assertAllGovernors(governance.rocGovernor.target);
        await assertExcludedGovernorsUnchanged(oldGovernorAddress);
        expect(await rifPro.balanceOf(rifProSource.address)).to.equal(0n);
        expect(await rifPro.balanceOf(changer.target)).to.equal(rifProAmount);
        expect(await rifPro.balanceOf(rifProRecipientAddress)).to.equal(0n);
        expect(await changer.rifProWithdrawn()).to.equal(false);
        expect(await changer.rifProUnlockTimestamp()).to.be.greaterThan(0n);
        expect(await changer.executed()).to.equal(true);
      });

      it("locks RIFPRO for 365 days and allows permissionless withdrawal to rifProRecipient after unlock", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const { changer, deployer, rifPro, rifProAmount, rifProRecipientAddress } = fixture;

        await expect(changer.connect(deployer).withdrawRifPro()).to.be.revertedWithCustomError(
          changer,
          "NotExecuted",
        );

        await executeMigration(fixture);

        const unlockTimestamp = await changer.rifProUnlockTimestamp();
        expect(await rifPro.balanceOf(changer.target)).to.equal(rifProAmount);
        expect(await rifPro.balanceOf(rifProRecipientAddress)).to.equal(0n);

        // Still locked 1 second before unlock
        await networkHelpers.time.setNextBlockTimestamp(unlockTimestamp - 1n);
        await expect(changer.connect(deployer).withdrawRifPro()).to.be.revertedWithCustomError(
          changer,
          "RifProStillLocked",
        );

        // Any caller can trigger withdrawal once unlocked, delivering funds to rifProRecipient
        await networkHelpers.time.setNextBlockTimestamp(unlockTimestamp);
        await expect(changer.connect(deployer).withdrawRifPro())
          .to.emit(changer, "RifProWithdrawn")
          .withArgs(rifProRecipientAddress, rifProAmount);

        expect(await rifPro.balanceOf(changer.target)).to.equal(0n);
        expect(await rifPro.balanceOf(rifProRecipientAddress)).to.equal(rifProAmount);
        expect(await changer.rifProWithdrawn()).to.equal(true);

        // Second withdrawal rejected
        await expect(changer.connect(deployer).withdrawRifPro()).to.be.revertedWithCustomError(
          changer,
          "RifProAlreadyWithdrawn",
        );
      });

      it("cannot be called directly or executed twice", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const { changer, rifProAmount, rifProSource } = fixture;

        await rifProSource.rifPro.approve(changer.target, rifProAmount);
        await expect(changer.execute()).to.be.revertedWith("not_authorized_changer");

        await executeFromOldGovernor(fixture, changer.target);
        await expect(executeFromOldGovernor(fixture, changer.target)).to.be.revertedWithCustomError(
          changer,
          "AlreadyExecuted",
        );
      });

      it("rolls the migration back when funding allowance or balance is insufficient", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const { changer, governance, oldGovernorAddress, rifProAmount, rifProSource } = fixture;

        await expect(executeFromOldGovernor(fixture, changer.target)).to.revert(ethers);
        await assertAllGovernors(oldGovernorAddress);
        expect(await changer.executed()).to.equal(false);

        await rifProSource.rifPro.transfer(governance.rocGovernor.target, 1n);
        await rifProSource.rifPro.approve(changer.target, rifProAmount);
        await expect(executeFromOldGovernor(fixture, changer.target)).to.revert(ethers);
        await assertAllGovernors(oldGovernorAddress);
        expect(await changer.executed()).to.equal(false);
      });

      it("executes a governed MocVendors change through a ROC vote and rejects the old Governor", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const mocVendors = new ethers.Contract(
          ROC_TARGETS.mocVendors,
          MOC_VENDORS_ABI,
          ethers.provider,
        );
        const previousMaxMarkup = await mocVendors.maxMarkup();
        const newMaxMarkup = previousMaxMarkup + 1n;

        const VendorsChangerFactory = await ethers.getContractFactory(
          "MocVendorsSetMaxMarkupChanger",
        );
        const parameterChanger = await VendorsChangerFactory.deploy(
          ROC_TARGETS.mocVendors,
          newMaxMarkup,
        );

        // Old MoC Governor can no longer execute changes on migrated RoC contracts
        await expect(executeFromOldGovernor(fixture, parameterChanger.target)).to.revert(ethers);
        expect(await mocVendors.maxMarkup()).to.equal(previousMaxMarkup);

        // New ROC Governance executes the changer through a complete vote
        await executeRocVote(fixture, parameterChanger.target);
        expect(await mocVendors.maxMarkup()).to.equal(newMaxMarkup);
      });

      it("keeps the RIF protocol (RoC) operational after migration (mintTP & redeemTP)", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { deployer } = fixture;
        const rifBucket = await ethers.getContractAt(
          "@moc/main/contracts/collateral/rc20/MocCARC20.sol:MocCARC20",
          ROC_TARGETS.rifBucket,
        );
        const rifQueue = await ethers.getContractAt(
          "@moc/main/contracts/queue/MocQueue.sol:MocQueue",
          ROC_TARGETS.rifQueue,
        );
        const guard = await ethers.getContractAt(
          "@moc/main/contracts/multiCollateral/MocMultiCollateralGuard.sol:MocMultiCollateralGuard",
          ROC_TARGETS.mocMultiCollateralGuard,
        );

        const acTokenAddress = await rifBucket.acToken();
        const tpTokenAddress = await rifBucket.tpTokens(0);
        const rifToken = new ethers.Contract(acTokenAddress, ERC20_ABI, deployer);
        const usdRifToken = new ethers.Contract(tpTokenAddress, ERC20_ABI, deployer);

        // Fund user with RIF from a known mainnet holder
        const rifAmount = ethers.parseEther("1000");
        await networkHelpers.impersonateAccount(KNOWN_RIF_HOLDER);
        await networkHelpers.setBalance(KNOWN_RIF_HOLDER, ethers.parseEther("10"));
        const holderSigner = await ethers.getSigner(KNOWN_RIF_HOLDER);
        const rifFromHolder = new ethers.Contract(acTokenAddress, ERC20_ABI, holderSigner);
        expect(await rifFromHolder.balanceOf(KNOWN_RIF_HOLDER)).to.be.gte(rifAmount);
        await rifFromHolder.transfer(deployer.address, rifAmount);

        const tpBefore = await usdRifToken.balanceOf(deployer.address);
        const rifBefore = await rifToken.balanceOf(deployer.address);
        const minOperWaitingBlk = Number(await rifQueue.minOperWaitingBlk());
        const baseFee = 60_000_000n;
        const priceUpdatesCost = await rifQueue.priceUpdatesCost();

        // Refresh the bucket price providers on the fork using the exact fork-block prices
        // to simulate off-chain OMOC oracle heartbeats after the ~55 blocks mined by Ignition.
        const DataProviderFactory = await ethers.getContractFactory(
          "@moc/roc/contracts/providers/DataProvider.sol:DataProvider",
        );
        const freshDataProvider = await DataProviderFactory.deploy(
          deployer.address,
          ethers.parseEther("1"),
        );
        const dataProviderCode = await ethers.provider.getCode(freshDataProvider.target);
        for (const { address, price } of fixture.oracleSnapshots) {
          await networkHelpers.setCode(address, dataProviderCode);
          await networkHelpers.setStorageAt(address, "0x1", price);
        }

        // Enqueue mintTP (OperType.mintTP = 3) with a deterministic block.basefee
        await rifToken.approve(ROC_TARGETS.rifBucket, rifAmount);
        const mintExecFee = ((await rifQueue.execCost(3)) + priceUpdatesCost) * baseFee;
        await networkHelpers.setNextBlockBaseFeePerGas(baseFee);
        await rifBucket.mintTP(
          tpTokenAddress,
          ethers.parseEther("1"),
          rifAmount,
          deployer.address,
          ethers.ZeroAddress,
          { value: mintExecFee, gasLimit: 2_000_000n },
        );

        await networkHelpers.mine(minOperWaitingBlk + 1);
        await guard.execute({ gasLimit: 5_000_000n });

        const tpAfterMint = await usdRifToken.balanceOf(deployer.address);
        expect(tpAfterMint).to.be.gt(tpBefore);

        // Enqueue redeemTP (OperType.redeemTP = 4)
        const tpToRedeem = tpAfterMint - tpBefore;
        await usdRifToken.approve(ROC_TARGETS.rifBucket, tpToRedeem);
        const redeemExecFee = ((await rifQueue.execCost(4)) + priceUpdatesCost) * baseFee;
        await networkHelpers.setNextBlockBaseFeePerGas(baseFee);
        await rifBucket.redeemTP(
          tpTokenAddress,
          tpToRedeem,
          0n,
          deployer.address,
          ethers.ZeroAddress,
          { value: redeemExecFee, gasLimit: 2_000_000n },
        );

        await networkHelpers.mine(minOperWaitingBlk + 1);
        await guard.execute({ gasLimit: 5_000_000n });

        const tpAfterRedeem = await usdRifToken.balanceOf(deployer.address);
        const rifAfterRedeem = await rifToken.balanceOf(deployer.address);
        expect(tpAfterRedeem).to.be.lt(tpAfterMint);
        expect(rifAfterRedeem).to.be.gt(rifBefore - rifAmount);

        // Verify real protocol fees from mintTP & redeemTP landed in rocFeeDistributor's RIF_BUCKET_FEES inbox
        const rifFeesInbox = await fixture.rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_FEES")),
        );
        expect(await rifToken.balanceOf(rifFeesInbox)).to.be.gt(0n);
      });

      it("migrates MoC & RoC flows to dual MocFeeDistributors, resets legacy thresholds, updates TasksRunner, and routes revenues per MIP264901", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const {
          governance,
          mocFeeDistributor,
          newTasks,
          oldGovernorAddress,
          rocFeeDistributor,
          rocTaskIngest,
        } = fixture;

        // 1. Governance split & source counts on the two MocFeeDistributor instances
        expect(ethers.getAddress(await mocFeeDistributor.governor())).to.equal(oldGovernorAddress);
        expect(ethers.getAddress(await rocFeeDistributor.governor())).to.equal(
          ethers.getAddress(governance.rocGovernor.target),
        );
        expect(await mocFeeDistributor.getConfiguredSourcesLength()).to.equal(4n);
        expect(await rocFeeDistributor.getConfiguredSourcesLength()).to.equal(11n);
        expect(
          await rocFeeDistributor.sourceInboxes(ethers.keccak256(ethers.toUtf8Bytes("RSK_LABS"))),
        ).to.not.equal(ethers.ZeroAddress);

        // 2. Upstream sources redirected to deterministic FeeSourceInboxes
        const coiner = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.coiner,
          [
            "function getDestination() view returns (address)",
            "function getSecondaryDestinationPercent() view returns (uint256)",
          ],
          ethers.provider,
        );
        const coinerInbox = await mocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("COINER")),
        );
        expect(ethers.getAddress(await coiner.getDestination())).to.equal(
          ethers.getAddress(coinerInbox),
        );
        expect(await coiner.getSecondaryDestinationPercent()).to.equal(0n);

        const mocInrate = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocInrate,
          [
            "function commissionsAddress() view returns (address)",
            "function bitProInterestAddress() view returns (address)",
          ],
          ethers.provider,
        );
        expect(ethers.getAddress(await mocInrate.commissionsAddress())).to.equal(
          ethers.getAddress(
            await mocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_FEES")),
            ),
          ),
        );
        expect(ethers.getAddress(await mocInrate.bitProInterestAddress())).to.equal(
          ethers.getAddress(
            await mocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_WEEKLY")),
            ),
          ),
        );

        const bucketAbi = [
          "function mocFeeFlowAddress() view returns (address)",
          "function tcInterestCollectorAddress() view returns (address)",
        ];
        const rifBucket = new ethers.Contract(ROC_TARGETS.rifBucket, bucketAbi, ethers.provider);
        const docBucket = new ethers.Contract(ROC_TARGETS.docBucket, bucketAbi, ethers.provider);
        const rifWeeklyInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_WEEKLY")),
        );
        expect(ethers.getAddress(await rifBucket.mocFeeFlowAddress())).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_FEES")),
            ),
          ),
        );
        expect(ethers.getAddress(await rifBucket.tcInterestCollectorAddress())).to.equal(
          ethers.getAddress(rifWeeklyInbox),
        );
        expect(ethers.getAddress(await docBucket.mocFeeFlowAddress())).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_FEES")),
            ),
          ),
        );
        expect(ethers.getAddress(await docBucket.tcInterestCollectorAddress())).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_WEEKLY")),
            ),
          ),
        );

        const guard = new ethers.Contract(
          ROC_TARGETS.mocMultiCollateralGuard,
          [
            "function coinbaseExecFeeRecipient() view returns (address)",
            "function priceUpdatesFeeRecipient() view returns (address)",
            "function rebalanceExecFeeRecipient(address) view returns (address)",
          ],
          ethers.provider,
        );
        expect(ethers.getAddress(await guard.coinbaseExecFeeRecipient())).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("GUARD_GAS_REFUND")),
            ),
          ),
        );
        expect(ethers.getAddress(await guard.priceUpdatesFeeRecipient())).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("GUARD_PRICE_FEES")),
            ),
          ),
        );
        expect(
          ethers.getAddress(await guard.rebalanceExecFeeRecipient(ROC_TARGETS.rifBucket)),
        ).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("RIF_REBALANCE")),
            ),
          ),
        );
        expect(
          ethers.getAddress(await guard.rebalanceExecFeeRecipient(ROC_TARGETS.docBucket)),
        ).to.equal(
          ethers.getAddress(
            await rocFeeDistributor.sourceInboxes(
              ethers.keccak256(ethers.toUtf8Bytes("DOC_REBALANCE")),
            ),
          ),
        );

        // 3. Legacy buffers & reverse auctions have thresholds reset to 0 for draining
        for (const bufAddr of MAINNET_MIGRATION_PARAMETERS.legacyBuffers) {
          const buf = new ethers.Contract(
            bufAddr,
            [
              "function getThreshold() view returns (uint256)",
              "function getNumOutputs() view returns (uint256)",
              "function getOutput(uint256) view returns (address, uint256, uint256, uint256)",
            ],
            ethers.provider,
          );
          expect(await buf.getThreshold()).to.equal(0n);
          const count = await buf.getNumOutputs();
          for (let i = 0n; i < count; i++) {
            const [, , , outThresh] = await buf.getOutput(i);
            expect(outThresh).to.equal(0n);
          }
        }
        for (const aucAddr of MAINNET_MIGRATION_PARAMETERS.legacyReverseAuctions) {
          const auc = new ethers.Contract(
            aucAddr,
            ["function orderThreshold() view returns (uint256)"],
            ethers.provider,
          );
          expect(await auc.orderThreshold()).to.equal(0n);
        }

        // 4. TasksRunner retired all 34 deprecated tasks and registered all 10 new tasks
        const tasksRunner = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.tasksRunner,
          ["function containsTask(address) view returns (bool)"],
          ethers.provider,
        );
        for (const oldTask of MAINNET_MIGRATION_PARAMETERS.deprecatedTasks) {
          expect(await tasksRunner.containsTask(oldTask)).to.equal(false);
        }
        for (const newTask of newTasks) {
          expect(await tasksRunner.containsTask(newTask)).to.equal(true);
        }

        // 5. End-to-end MIP264901 ingestion on rocFeeDistributor via TaskIngestSources:
        //    send 1,000 RIF to RIF_BUCKET_WEEKLY inbox -> 0% MIMlabs, 70% rifBeneficiary, 30% queued RIF->MOC
        const rifToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.rifToken,
          ERC20_ABI,
          ethers.provider,
        );
        const mimlabsBefore = await rifToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.mimlabs);
        const beneficiaryBefore = await rifToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.rifBeneficiary,
        );
        const weeklyAmount = ethers.parseEther("1000");

        await networkHelpers.impersonateAccount(KNOWN_RIF_HOLDER);
        await networkHelpers.setBalance(KNOWN_RIF_HOLDER, ethers.parseEther("10"));
        const holderSigner = await ethers.getSigner(KNOWN_RIF_HOLDER);
        await rifToken.connect(holderSigner).transfer(rifWeeklyInbox, weeklyAmount);

        expect(await rocTaskIngest.checkTask()).to.equal(true);
        await rocTaskIngest.runTask();

        expect(
          (await rifToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.mimlabs)) - mimlabsBefore,
        ).to.equal(0n);
        expect(
          (await rifToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifBeneficiary)) -
            beneficiaryBefore,
        ).to.equal(ethers.parseEther("700"));
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.rifToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.equal(ethers.parseEther("300"));
      });

      it("ingests MoC flows (COINER Option B & MOC_V1_WEEKLY) and executes live rBTC->MOC swap", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { deployer, mocFeeDistributor, mocTaskIngest, mocTaskSwapRbtcToMoc } = fixture;
        const mocToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocToken,
          ERC20_ABI,
          ethers.provider,
        );

        // 1. COINER (Option B): 2,000 MOC -> 25% Cold Wallet, 52.5% Supporters, 2.25% TasksRunner, 20.25% BTC/USD
        const coinerInbox = await mocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("COINER")),
        );
        const coinerAmount = ethers.parseEther("2000");

        await networkHelpers.impersonateAccount(MAINNET_MIGRATION_PARAMETERS.supporters);
        await networkHelpers.setBalance(
          MAINNET_MIGRATION_PARAMETERS.supporters,
          ethers.parseEther("10"),
        );
        const supportersSigner = await ethers.getSigner(MAINNET_MIGRATION_PARAMETERS.supporters);
        await mocToken.connect(supportersSigner).transfer(coinerInbox, coinerAmount);

        const coldBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.coldWallet);
        const supportersBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.supporters);
        const tasksRunnerBefore = await mocToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.tasksRunner,
        );
        const btcPairBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair);

        expect(await mocTaskIngest.checkTask()).to.equal(true);
        await mocTaskIngest.runTask();

        expect(
          (await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.coldWallet)) - coldBefore,
        ).to.equal(ethers.parseEther("500"));
        expect(
          (await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.supporters)) - supportersBefore,
        ).to.equal(ethers.parseEther("1050"));
        expect(
          (await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner)) - tasksRunnerBefore,
        ).to.equal(ethers.parseEther("45"));
        expect(
          (await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair)) - btcPairBefore,
        ).to.equal(ethers.parseEther("405"));

        // 2. MOC_V1_WEEKLY: 0.05 rBTC -> 50% MIMlabs direct, 50% queued rBTC->MOC (70/3/27)
        const mocWeeklyInbox = await mocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_WEEKLY")),
        );
        const mimlabsRbtcBefore = await ethers.provider.getBalance(
          MAINNET_MIGRATION_PARAMETERS.mimlabs,
        );
        await deployer.sendTransaction({
          to: mocWeeklyInbox,
          value: ethers.parseEther("0.05"),
        });

        expect(await mocTaskIngest.checkTask()).to.equal(true);
        await mocTaskIngest.runTask();

        expect(
          (await ethers.provider.getBalance(MAINNET_MIGRATION_PARAMETERS.mimlabs)) -
            mimlabsRbtcBefore,
        ).to.equal(ethers.parseEther("0.025"));
        expect(
          await mocFeeDistributor.totalPendingSwapIn(
            ethers.ZeroAddress,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.equal(ethers.parseEther("0.025"));

        // 3. Execute live rBTC -> MOC swap via commonSwapper
        const supBeforeSwap = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.supporters);
        const trBeforeSwap = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner);
        const btcBeforeSwap = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair);

        expect(await mocTaskSwapRbtcToMoc.checkTask()).to.equal(true);
        await mocTaskSwapRbtcToMoc.runTask();

        expect(
          await mocFeeDistributor.totalPendingSwapIn(
            ethers.ZeroAddress,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.be.lessThan(ethers.parseEther("0.025"));
        expect(await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.supporters)).to.be.greaterThan(
          supBeforeSwap,
        );
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner),
        ).to.be.greaterThan(trBeforeSwap);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair),
        ).to.be.greaterThan(btcBeforeSwap);
      });

      it("executes live RIF->MOC, DOC->RIF (DocToRifPriceProvider), and DOC->MOC swaps on rocFeeDistributor", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const {
          deployer,
          docToRifPriceProvider,
          rocFeeDistributor,
          rocTaskIngest,
          rocTaskSwapRifToMoc,
          rocTaskSwapDocToRif,
          rocTaskSwapDocToMoc,
        } = fixture;

        // Verify DocToRifPriceProvider was whitelisted on live rifUsdCoinPair during execute()
        const rifUsdCoinPair = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.rifUsdCoinPair,
          ["function isPricePeekWhitelisted(address) view returns (bool)"],
          ethers.provider,
        );
        expect(await rifUsdCoinPair.isPricePeekWhitelisted(docToRifPriceProvider.target)).to.equal(
          true,
        );

        // Refresh oracle prices on the fork using exact fork-block snapshots (Ignition mines ~55 blocks)
        const DataProviderFactory = await ethers.getContractFactory(
          "@moc/roc/contracts/providers/DataProvider.sol:DataProvider",
        );
        const freshDataProvider = await DataProviderFactory.deploy(
          deployer.address,
          ethers.parseEther("1"),
        );
        const dataProviderCode = await ethers.provider.getCode(freshDataProvider.target);
        for (const { address, price } of fixture.oracleSnapshots) {
          await networkHelpers.setCode(address, dataProviderCode);
          await networkHelpers.setStorageAt(address, "0x1", price);
        }
        const rifToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.rifToken,
          ERC20_ABI,
          ethers.provider,
        );
        const docToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.docToken,
          ERC20_ABI,
          ethers.provider,
        );
        const mocToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocToken,
          ERC20_ABI,
          ethers.provider,
        );

        // 1. RIF_BUCKET_WEEKLY: 20,000 RIF -> 30% (6,000 RIF) queued RIF->MOC (> 5,000 RIF threshold)
        const rifWeeklyInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_WEEKLY")),
        );
        await networkHelpers.impersonateAccount(ROC_TARGETS.rifBucket);
        await networkHelpers.setBalance(ROC_TARGETS.rifBucket, ethers.parseEther("10"));
        const rifHolderSigner = await ethers.getSigner(ROC_TARGETS.rifBucket);
        await rifToken
          .connect(rifHolderSigner)
          .transfer(rifWeeklyInbox, ethers.parseEther("20000"));

        await rocTaskIngest.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.rifToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.equal(ethers.parseEther("6000"));

        const rifPairMocBefore = await mocToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.rifUsdCoinPair,
        );
        const trMocBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner);
        const btcPairMocBefore = await mocToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair,
        );

        expect(await rocTaskSwapRifToMoc.checkTask()).to.equal(true);
        await rocTaskSwapRifToMoc.runTask();

        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.rifToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.be.lessThan(ethers.parseEther("6000"));
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifUsdCoinPair),
        ).to.be.greaterThan(rifPairMocBefore);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner),
        ).to.be.greaterThan(trMocBefore);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair),
        ).to.be.greaterThan(btcPairMocBefore);

        // 2. DOC_BUCKET_WEEKLY: 1,500 DOC -> 70% (1,050 DOC) queued DOC->RIF, 30% (450 DOC) queued DOC->MOC
        const docWeeklyInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_WEEKLY")),
        );
        const mocV1ConnectorAddr = await new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocV1Protocol,
          ["function connector() view returns (address)"],
          ethers.provider,
        ).connector();
        const mocExchangeAddr = await new ethers.Contract(
          mocV1ConnectorAddr,
          ["function mocExchange() view returns (address)"],
          ethers.provider,
        ).mocExchange();
        await networkHelpers.impersonateAccount(mocExchangeAddr);
        await networkHelpers.setBalance(mocExchangeAddr, ethers.parseEther("10"));
        const mocExchangeSigner = await ethers.getSigner(mocExchangeAddr);
        const docMinter = new ethers.Contract(
          docToken.target,
          ["function mint(address account, uint256 amount) returns (bool)"],
          mocExchangeSigner,
        );
        await docMinter.mint(docWeeklyInbox, ethers.parseEther("1500"));

        await rocTaskIngest.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.docToken,
            MAINNET_MIGRATION_PARAMETERS.rifToken,
          ),
        ).to.equal(ethers.parseEther("1050"));
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.docToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.equal(ethers.parseEther("450"));

        // 2a. Execute live DOC -> RIF swap (exercises DocToRifPriceProvider + multihopSwapper)
        const beneficiaryRifBefore = await rifToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.rifBeneficiary,
        );
        expect(await rocTaskSwapDocToRif.checkTask()).to.equal(true);
        await rocTaskSwapDocToRif.runTask();

        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.docToken,
            MAINNET_MIGRATION_PARAMETERS.rifToken,
          ),
        ).to.be.lessThan(ethers.parseEther("1050"));
        expect(
          await rifToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifBeneficiary),
        ).to.be.greaterThan(beneficiaryRifBefore);

        // 2b. Execute live DOC -> MOC swap
        const trMocBeforeDoc = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner);
        const btcPairMocBeforeDoc = await mocToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair,
        );
        expect(await rocTaskSwapDocToMoc.checkTask()).to.equal(true);
        await rocTaskSwapDocToMoc.runTask();

        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.docToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.be.lessThan(ethers.parseEther("450"));
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner),
        ).to.be.greaterThan(trMocBeforeDoc);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair),
        ).to.be.greaterThan(btcPairMocBeforeDoc);
      });

      it("ingests RSK_LABS, GUARD_GAS_REFUND, and GUARD_PRICE_FEES on rocFeeDistributor and swaps rBTC->MOC", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { deployer, rocFeeDistributor, rocTaskIngest, rocTaskSwapRbtcToMoc } = fixture;
        const mocToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocToken,
          ERC20_ABI,
          ethers.provider,
        );

        const rskLabsInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("RSK_LABS")),
        );
        const guardGasInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("GUARD_GAS_REFUND")),
        );
        const guardPriceInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("GUARD_PRICE_FEES")),
        );

        await deployer.sendTransaction({ to: rskLabsInbox, value: ethers.parseEther("0.02") });
        await deployer.sendTransaction({ to: guardGasInbox, value: ethers.parseEther("0.02") });
        await deployer.sendTransaction({ to: guardPriceInbox, value: ethers.parseEther("0.02") });

        expect(await rocTaskIngest.checkTask()).to.equal(true);
        await rocTaskIngest.runTask();

        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            ethers.ZeroAddress,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.equal(ethers.parseEther("0.06"));

        const rifPairBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifUsdCoinPair);
        const btcPairBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair);
        const trBefore = await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner);

        expect(await rocTaskSwapRbtcToMoc.checkTask()).to.equal(true);
        await rocTaskSwapRbtcToMoc.runTask();

        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            ethers.ZeroAddress,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
          ),
        ).to.be.lessThan(ethers.parseEther("0.06"));
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifUsdCoinPair),
        ).to.be.greaterThan(rifPairBefore);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.btcUsdCoinPair),
        ).to.be.greaterThan(btcPairBefore);
        expect(
          await mocToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.tasksRunner),
        ).to.be.greaterThan(trBefore);
      });

      it("allows ROC governance to update rocFeeDistributor swapConfig via vote and rejects oldGovernor", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { rocFeeDistributor } = fixture;
        const newThreshold = ethers.parseEther("7500");

        const swapConfigChanger = await ethers.deployContract(
          "MocFeeDistributorSetSwapConfigChanger",
          [
            rocFeeDistributor.target,
            MAINNET_MIGRATION_PARAMETERS.rifToken,
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            MAINNET_MIGRATION_PARAMETERS.multihopSwapper,
            MAINNET_MIGRATION_PARAMETERS.rifToMocPriceProvider,
            newThreshold,
            BigInt(MAINNET_MIGRATION_PARAMETERS.rifToMocSlippage),
          ],
        );

        await expect(
          executeFromOldGovernor(fixture, swapConfigChanger.target),
        ).to.be.revertedWithCustomError(rocFeeDistributor, "NotAuthorizedChanger");

        await executeRocVote(fixture, swapConfigChanger.target);

        const cfg = await rocFeeDistributor.swapConfigs(
          MAINNET_MIGRATION_PARAMETERS.rifToken,
          MAINNET_MIGRATION_PARAMETERS.mocToken,
        );
        expect(cfg.orderThreshold).to.equal(newThreshold);
      });

      it("upgrades both a UUPS RoC contract (rocFeeDistributor) and a governance TransparentProxy (rocGovernedRegistry) via ROC votes", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { governance, rocFeeDistributor } = fixture;
        const EIP1967_IMPL_SLOT =
          "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

        // 1. UUPS upgrade on rocFeeDistributor via ROC vote
        const FeeDistributorFactory = await ethers.getContractFactory(
          "@moc/flow-v31/contracts/feeDistributor/MocFeeDistributor.sol:MocFeeDistributor",
        );
        const newFeeDistributorImpl = await FeeDistributorFactory.deploy();
        const uupsChanger = await ethers.deployContract("UupsUpgradeChanger", [
          rocFeeDistributor.target,
          newFeeDistributorImpl.target,
        ]);

        await expect(
          executeFromOldGovernor(fixture, uupsChanger.target),
        ).to.be.revertedWithCustomError(rocFeeDistributor, "NotAuthorizedChanger");

        await executeRocVote(fixture, uupsChanger.target);

        const actualImplSlot = await ethers.provider.getStorage(
          rocFeeDistributor.target,
          EIP1967_IMPL_SLOT,
        );
        expect(ethers.getAddress("0x" + actualImplSlot.slice(26))).to.equal(
          ethers.getAddress(newFeeDistributorImpl.target),
        );

        // 2. TransparentProxy upgrade on rocGovernedRegistry via rocUpgradeDelegator -> rocProxyAdmin
        const RegistryFactory = await ethers.getContractFactory(
          "@moc/voting/contracts/GovernedRegistry.sol:GovernedRegistry",
        );
        const newRegistryImpl = await RegistryFactory.deploy();
        const transparentChanger = await ethers.deployContract("UpgradeDelegatorChanger", [
          governance.rocUpgradeDelegator.target,
          governance.rocGovernedRegistry.target,
          newRegistryImpl.target,
        ]);

        await executeRocVote(fixture, transparentChanger.target);

        expect(
          ethers.getAddress(
            await governance.rocProxyAdmin.getProxyImplementation(
              governance.rocGovernedRegistry.target,
            ),
          ),
        ).to.equal(ethers.getAddress(newRegistryImpl.target));
      });

      it("executes live MOC->rBTC, MOC->RIF, and MOC->DOC swaps on mocFeeDistributor and rocFeeDistributor", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const {
          deployer,
          mocFeeDistributor,
          mocTaskIngest,
          mocTaskSwapMocToRbtc,
          rocFeeDistributor,
          rocTaskIngest,
          rocTaskSwapMocToRif,
          rocTaskSwapMocToDoc,
        } = fixture;

        // Refresh oracle prices on the fork after Ignition's ~55 blocks
        const DataProviderFactory = await ethers.getContractFactory(
          "@moc/roc/contracts/providers/DataProvider.sol:DataProvider",
        );
        const freshDataProvider = await DataProviderFactory.deploy(
          deployer.address,
          ethers.parseEther("1"),
        );
        const dataProviderCode = await ethers.provider.getCode(freshDataProvider.target);
        for (const { address, price } of fixture.oracleSnapshots) {
          await networkHelpers.setCode(address, dataProviderCode);
          await networkHelpers.setStorageAt(address, "0x1", price);
        }

        const mocToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocToken,
          ERC20_ABI,
          ethers.provider,
        );
        const rifToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.rifToken,
          ERC20_ABI,
          ethers.provider,
        );
        const docToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.docToken,
          ERC20_ABI,
          ethers.provider,
        );

        await networkHelpers.impersonateAccount(MAINNET_MIGRATION_PARAMETERS.supporters);
        await networkHelpers.setBalance(
          MAINNET_MIGRATION_PARAMETERS.supporters,
          ethers.parseEther("10"),
        );
        const mocWhale = await ethers.getSigner(MAINNET_MIGRATION_PARAMETERS.supporters);

        // 1. MoC MOC_V1_FEES (MOC): 250,000 MOC -> 10% (25,000 MOC) queued MOC->rBTC (> 20,000 threshold)
        const mocV1FeesInbox = await mocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("MOC_V1_FEES")),
        );
        await mocToken.connect(mocWhale).transfer(mocV1FeesInbox, ethers.parseEther("250000"));
        await mocTaskIngest.runTask();
        expect(
          await mocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            ethers.ZeroAddress,
          ),
        ).to.equal(ethers.parseEther("25000"));

        const mocV1RbtcBefore = await ethers.provider.getBalance(
          MAINNET_MIGRATION_PARAMETERS.mocV1Protocol,
        );
        expect(await mocTaskSwapMocToRbtc.checkTask()).to.equal(true);
        await mocTaskSwapMocToRbtc.runTask();
        expect(
          await mocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            ethers.ZeroAddress,
          ),
        ).to.be.lessThan(ethers.parseEther("25000"));
        expect(
          await ethers.provider.getBalance(MAINNET_MIGRATION_PARAMETERS.mocV1Protocol),
        ).to.be.greaterThan(mocV1RbtcBefore);

        // 2. RoC RIF_BUCKET_FEES (MOC): 40,000 MOC -> 77.5% (31,000 MOC) queued MOC->RIF (> 20,000 threshold)
        const rifFeesInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("RIF_BUCKET_FEES")),
        );
        await mocToken.connect(mocWhale).transfer(rifFeesInbox, ethers.parseEther("40000"));
        await rocTaskIngest.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            MAINNET_MIGRATION_PARAMETERS.rifToken,
          ),
        ).to.equal(ethers.parseEther("31000"));

        const rifBucketBefore = await rifToken.balanceOf(ROC_TARGETS.rifBucket);
        const beneficiaryBefore = await rifToken.balanceOf(
          MAINNET_MIGRATION_PARAMETERS.rifBeneficiary,
        );
        expect(await rocTaskSwapMocToRif.checkTask()).to.equal(true);
        await rocTaskSwapMocToRif.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            MAINNET_MIGRATION_PARAMETERS.rifToken,
          ),
        ).to.be.lessThan(ethers.parseEther("31000"));
        expect(await rifToken.balanceOf(ROC_TARGETS.rifBucket)).to.be.greaterThan(rifBucketBefore);
        expect(
          await rifToken.balanceOf(MAINNET_MIGRATION_PARAMETERS.rifBeneficiary),
        ).to.be.greaterThan(beneficiaryBefore);

        // 3. RoC DOC_BUCKET_FEES (MOC): 100,000 MOC -> 25% (25,000 MOC) queued MOC->DOC (> 20,000 threshold)
        const docFeesInbox = await rocFeeDistributor.sourceInboxes(
          ethers.keccak256(ethers.toUtf8Bytes("DOC_BUCKET_FEES")),
        );
        await mocToken.connect(mocWhale).transfer(docFeesInbox, ethers.parseEther("100000"));
        await rocTaskIngest.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            MAINNET_MIGRATION_PARAMETERS.docToken,
          ),
        ).to.equal(ethers.parseEther("25000"));

        const docBucketBefore = await docToken.balanceOf(ROC_TARGETS.docBucket);
        expect(await rocTaskSwapMocToDoc.checkTask()).to.equal(true);
        await rocTaskSwapMocToDoc.runTask();
        expect(
          await rocFeeDistributor.totalPendingSwapIn(
            MAINNET_MIGRATION_PARAMETERS.mocToken,
            MAINNET_MIGRATION_PARAMETERS.docToken,
          ),
        ).to.be.lessThan(ethers.parseEther("25000"));
        expect(await docToken.balanceOf(ROC_TARGETS.docBucket)).to.be.greaterThan(docBucketBefore);
      });

      it("allows permissionless draining of legacy Buffers and ReverseAuctions after thresholds are reset to zero", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { deployer } = fixture;
        const mocToken = new ethers.Contract(
          MAINNET_MIGRATION_PARAMETERS.mocToken,
          ERC20_ABI,
          ethers.provider,
        );

        // 1. Drain legacy mocRewardsBuffer (legacyBuffers[0]) with a tiny 10 MOC dust amount
        const legacyBufferAddr = MAINNET_MIGRATION_PARAMETERS.legacyBuffers[0];
        const legacyBuffer = new ethers.Contract(
          legacyBufferAddr,
          ["function liquidate() external", "function flush(uint256 index) external"],
          deployer,
        );
        await networkHelpers.impersonateAccount(MAINNET_MIGRATION_PARAMETERS.supporters);
        await networkHelpers.setBalance(
          MAINNET_MIGRATION_PARAMETERS.supporters,
          ethers.parseEther("10"),
        );
        const mocWhale = await ethers.getSigner(MAINNET_MIGRATION_PARAMETERS.supporters);
        await mocToken.connect(mocWhale).transfer(legacyBufferAddr, ethers.parseEther("10"));

        const bufBalBefore = await mocToken.balanceOf(legacyBufferAddr);
        await legacyBuffer.liquidate();
        await legacyBuffer.flush(0);
        await legacyBuffer.flush(1);
        await legacyBuffer.flush(2);
        expect(await mocToken.balanceOf(legacyBufferAddr)).to.be.lessThan(bufBalBefore);

        // 2. Drain legacy rBTC->MOC ReverseAuction (legacyReverseAuctions[0]) with 0.001 rBTC dust
        const legacyAuctionAddr = MAINNET_MIGRATION_PARAMETERS.legacyReverseAuctions[0];
        const legacyAuction = new ethers.Contract(
          legacyAuctionAddr,
          ["function triggerOrders() external"],
          deployer,
        );
        await deployer.sendTransaction({
          to: legacyAuctionAddr,
          value: ethers.parseEther("0.001"),
        });
        const balBefore = await ethers.provider.getBalance(legacyAuctionAddr);
        await legacyAuction.triggerOrders();
        expect(await ethers.provider.getBalance(legacyAuctionAddr)).to.be.lessThan(balBefore);
      });

      it("enforces pauser isolation between mocFeeDistributor (mocPauser) and rocFeeDistributor (rocPauser)", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        await executeMigration(fixture);

        const { mocFeeDistributor, rocFeeDistributor } = fixture;
        const mocPauserAddr = MAINNET_MIGRATION_PARAMETERS.mocPauser;
        const rocPauserAddr = MAINNET_MIGRATION_PARAMETERS.rocPauser;
        expect(ethers.getAddress(mocPauserAddr)).to.not.equal(ethers.getAddress(rocPauserAddr));

        await networkHelpers.impersonateAccount(mocPauserAddr);
        await networkHelpers.setBalance(mocPauserAddr, ethers.parseEther("10"));
        const mocPauserSigner = await ethers.getSigner(mocPauserAddr);

        await networkHelpers.impersonateAccount(rocPauserAddr);
        await networkHelpers.setBalance(rocPauserAddr, ethers.parseEther("10"));
        const rocPauserSigner = await ethers.getSigner(rocPauserAddr);

        // mocPauser can pause/unpause mocFeeDistributor, but NOT rocFeeDistributor
        await mocFeeDistributor.connect(mocPauserSigner).pause();
        expect(await mocFeeDistributor.paused()).to.equal(true);
        await mocFeeDistributor.connect(mocPauserSigner).unpause();
        expect(await mocFeeDistributor.paused()).to.equal(false);
        await expect(rocFeeDistributor.connect(mocPauserSigner).pause()).to.revert(ethers);

        // rocPauser can pause/unpause rocFeeDistributor, but NOT mocFeeDistributor
        await rocFeeDistributor.connect(rocPauserSigner).pause();
        expect(await rocFeeDistributor.paused()).to.equal(true);
        await rocFeeDistributor.connect(rocPauserSigner).unpause();
        expect(await rocFeeDistributor.paused()).to.equal(false);
        await expect(mocFeeDistributor.connect(rocPauserSigner).pause()).to.revert(ethers);
      });
    });
  },
);
