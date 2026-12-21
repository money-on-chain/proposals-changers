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
      expect(rifUsdValid).to.equal(true);
      expect(docUsdValid).to.equal(true);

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

      const oldGovernor = new ethers.Contract(oldGovernorAddress, GOVERNOR_ABI, ethers.provider);
      const oldGovernorOwnerAddress = ethers.getAddress(await oldGovernor.owner());

      return {
        changer,
        deployer,
        governance,
        initialRecipient,
        oldGovernorAddress,
        oldGovernorOwnerAddress,
        oracleSnapshots: [
          { address: rifUsdPriceProvider, price: rifUsdPrice },
          { address: docUsdPriceProvider, price: docUsdPrice },
        ],
        rifPro,
        rifProAmount,
        rifProRecipientAddress,
        rifProSource,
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

        await expect(executeMigration(fixture))
          .to.emit(changer, "RocGovernanceMigrated")
          .withArgs(
            oldGovernorAddress,
            governance.rocGovernor.target,
            rifProRecipientAddress,
            rifProAmount,
          );

        await assertAllGovernors(governance.rocGovernor.target);
        await assertExcludedGovernorsUnchanged(oldGovernorAddress);
        expect(await rifPro.balanceOf(rifProSource.address)).to.equal(0n);
        expect(await rifPro.balanceOf(rifProRecipientAddress)).to.equal(rifProAmount);
        expect(await changer.executed()).to.equal(true);
      });

      it("cannot be called directly or executed twice", async () => {
        const fixture = await networkHelpers.loadFixture(e2eFixture);
        const { changer, rifPro, rifProAmount, rifProSource } = fixture;

        await rifProSource.rifPro.approve(changer.target, rifProAmount);
        await expect(changer.execute()).to.be.revertedWithCustomError(
          rifPro,
          "NotAuthorizedChanger",
        );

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
      });
    });
  },
);
