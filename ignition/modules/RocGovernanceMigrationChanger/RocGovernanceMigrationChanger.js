import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { batchModule } from "ignition-utils";

const RocGovernanceMigrationChangerModule = buildModule("RocGovernanceMigrationChanger", (m) => {
  const expectedOldGovernor = m.getParameter("expectedOldGovernor");
  const newGovernor = m.getParameter("newGovernor");
  const expectedNewGovernorOwner = m.getParameter("expectedNewGovernorOwner");
  const mocMultiCollateralGuard = m.getParameter("mocMultiCollateralGuard");
  const rifProSource = m.getParameter("rifProSource");
  const rifProRecipient = m.getParameter("rifProRecipient");
  const rifProAmount = m.getParameter("rifProAmount");

  const rocGovernanceMigrationChanger = m.contract("RocGovernanceMigrationChanger", [
    expectedOldGovernor,
    newGovernor,
    expectedNewGovernorOwner,
    mocMultiCollateralGuard,
    rifProSource,
    rifProRecipient,
    rifProAmount,
  ]);

  return { rocGovernanceMigrationChanger };
});

export default batchModule(RocGovernanceMigrationChangerModule);
