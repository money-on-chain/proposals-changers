// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import { Test } from "forge-std/Test.sol";
import { MocRC20 } from "@moc/main/contracts/tokens/MocRC20.sol";
import { RocGovernanceMigrationChanger, IGoverned, IMocMultiCollateralGuard, IOwnableView } from "../changers/roc_governance_migration/RocGovernanceMigrationChanger.sol";
import { IChangeContract } from "../interfaces/IChangeContract.sol";
import { IGovernor } from "../interfaces/IGovernor.sol";

interface IMocVendorsMaxMarkup {
  function maxMarkup() external view returns (uint256);
  function setMaxMarkup(uint256 maxMarkup) external;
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
 * @notice Executes RocGovernanceMigrationChanger against Rootstock mainnet RoC contracts.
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

  RocTestGovernor internal newGovernor;
  MocRC20 internal rifPro;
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
    oldGovernor = vm.parseJsonAddress(params, ".RocGovernanceMigrationChanger.expectedOldGovernor");
    mocMultiCollateralGuard = vm.parseJsonAddress(
      params,
      ".RocGovernanceMigrationChanger.mocMultiCollateralGuard"
    );
    rifProSource = vm.parseJsonAddress(params, ".RocGovernanceMigrationChanger.rifProSource");
    rifProRecipient = vm.parseJsonAddress(params, ".RocGovernanceMigrationChanger.rifProRecipient");
    rifProAmount = vm.parseUint(
      vm.parseJsonString(params, ".RocGovernanceMigrationChanger.rifProAmount")
    );
    expectedNewGovernorOwner = vm.parseJsonAddress(
      params,
      ".RocGovernanceMigrationChanger.expectedNewGovernorOwner"
    );

    address[9] memory preTargets = [
      mocMultiCollateralGuard,
      RIF_BUCKET,
      DOC_BUCKET,
      RIF_QUEUE,
      DOC_QUEUE,
      USD_RIF_TOKEN,
      DOC_PRO_TOKEN,
      RIF_PRO_TOKEN,
      MOC_VENDORS
    ];
    for (uint256 i = 0; i < preTargets.length; i++) {
      assertEq(IGoverned(preTargets[i]).governor(), oldGovernor);
    }

    newGovernor = new RocTestGovernor(expectedNewGovernorOwner);

    rifPro = MocRC20(RIF_PRO_TOKEN);
    vm.prank(RIF_BUCKET);
    rifPro.mint(rifProSource, rifProAmount);

    changer = new RocGovernanceMigrationChanger(
      IGovernor(oldGovernor),
      IGovernor(address(newGovernor)),
      expectedNewGovernorOwner,
      IMocMultiCollateralGuard(mocMultiCollateralGuard),
      rifProSource,
      rifProRecipient,
      rifProAmount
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

    _assertAllGovernors(address(newGovernor));
    _assertExcludedGovernorsUnchanged();
    assertTrue(changer.executed());
  }

  function testForkAtomicallyTransfersRifProToConfiguredRecipient() public {
    _executeMigration();

    assertEq(rifPro.balanceOf(rifProSource), 0);
    assertEq(rifPro.balanceOf(rifProRecipient), rifProAmount);
    assertTrue(changer.executed());
  }

  function testForkCannotBeCalledDirectlyOrExecutedTwice() public {
    vm.prank(rifProSource);
    rifPro.approve(address(changer), rifProAmount);

    // Direct call reverts because governed targets reject unauthorized changers.
    vm.expectRevert(abi.encodeWithSignature("NotAuthorizedChanger()"));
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
    // Missing allowance
    vm.expectRevert();
    _executeFromOldGovernor(IChangeContract(address(changer)));
    _assertAllGovernors(oldGovernor);
    assertFalse(changer.executed());

    // Insufficient balance with sufficient allowance
    vm.startPrank(rifProSource);
    assertTrue(rifPro.transfer(address(newGovernor), 1));
    rifPro.approve(address(changer), rifProAmount);
    vm.stopPrank();

    vm.expectRevert();
    _executeFromOldGovernor(IChangeContract(address(changer)));
    _assertAllGovernors(oldGovernor);
    assertFalse(changer.executed());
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

  function _assertAllGovernors(address expectedGovernor) internal view {
    address[9] memory targets = [
      mocMultiCollateralGuard,
      RIF_BUCKET,
      DOC_BUCKET,
      RIF_QUEUE,
      DOC_QUEUE,
      USD_RIF_TOKEN,
      DOC_PRO_TOKEN,
      RIF_PRO_TOKEN,
      MOC_VENDORS
    ];
    for (uint256 i = 0; i < targets.length; i++) {
      assertEq(IGoverned(targets[i]).governor(), expectedGovernor);
    }
  }

  function _assertExcludedGovernorsUnchanged() internal view {
    address[9] memory excluded = [
      0x9C66296938d849802fFa879A20fdC11B58C55851, // rifCommissionSplitterV2
      0x6C22ff31fbdF725d30F206efFF9f8a2a11fAf948, // rifCommissionSplitterV3
      0xfc5E1B8468327B60cA1C6e32672249De9a10FfDc, // docCommissionSplitterV2
      0x09A84d61c1A10f1D5fb3267DFb00D16ca0DaCC30, // rifProRewardsBuffer
      0x9Ea22Ca83dD42A4b8E4C797bBcd6dFE4413EE8F8, // rocrRewardsBuffer
      0x323f6117A256E8f697Ac8d2816eb71e9B7134809, // rifToMocRocRewardsReverseAuction
      0xd3D1aFc638cEF2C55D2Ee33e0C355972f11Be065, // mocToRifRifBucketReverseAuction
      0x883e3433c236Abd3c301FFc9B59EA478C0C21c9a, // docToMocRocRewardsReverseAuction
      0x3EB689a01c4e8ccaC7c72097104FF37Ccf907bBE // mocToDocDocBucketReverseAuction
    ];
    for (uint256 i = 0; i < excluded.length; i++) {
      assertEq(IGoverned(excluded[i]).governor(), oldGovernor);
    }
  }
}
