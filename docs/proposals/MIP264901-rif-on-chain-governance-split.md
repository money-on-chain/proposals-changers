# RIF on Chain Governance Split

> :memo: `MIP#264901`

> :warning: **Status: `Draft`**

## Overview

Rootstock Labs proposes to move governance of RIF on Chain (RoC) from Money on Chain (MoC) to a dedicated governance system using a new ROC token, so RoC can make its own protocol and operational decisions. If MOC holders approve the proposal and it executes successfully, eligible MOC holders will receive time-locked RIFPRO allocations funded by Rootstock Labs.

## Motivation

Rootstock Labs supports the RIF ecosystem and proposes to take responsibility for RoC governance so it can set priorities for the protocol, manage its upgrades and operating parameters, and decide how to fund the services RoC relies on. The split also gives Rootstock Labs a way to bring RIF holders and other participants into RoC governance over time by distributing ROC voting tokens.

MOC holders currently govern RoC and will decide whether to approve the transfer. Once the approved proposal executes, the new RoC governance will take over authority for the affected contracts, including decisions about protocol revenue. As part of the proposed handover, Rootstock Labs will fund a time-locked distribution of RIFPRO to eligible MOC holders, contingent on approval and successful execution.

## Proposed changes

### Give RoC its own governance

The new ROC governance token will have a fixed supply of 1 billion tokens. At deployment, the full supply will be sent to a wallet designated by Rootstock Labs. Rootstock Labs can use the tokens it holds to participate in RoC governance or transfer some to RIF holders or other parties, who could then submit and vote on RoC proposals subject to the governance rules. The voting section of the RoC dApp is intended to follow the same proposal and voting process used in the MoC dApp. MOC holders will continue to govern Money on Chain.

RoC governance will launch with the same proposal and voting timings and thresholds in use by MoC governance at the time of deployment. Those settings will stay in place while Rootstock Labs reviews how they work in practice. Any later changes will go through RoC governance.

### Powers of the new RoC governance

The new governance will have full authority over the RoC protocol, including the power to make changes like these.

- Change coverage parameters.
- Add new collateral buckets and pegged tokens.
- Change the fees RoC collects and decide who receives protocol revenue and how it is shared.
- Change vendor settings.
- Upgrade any RoC protocol contract under its authority.

### Keep existing ties to MoC and OMOC at launch

The handover focuses on transferring governance. To minimize disruption at launch, users can continue paying fees at a discount in MOC, and RoC will continue routing revenue to its current recipients, including MOC holders and the Money on Chain Foundation. RoC will also keep using OMOC for DOC and RIF/USD prices and for automation through TasksRunner, with the same share of revenue going to OMOC operators.

After the split, the new RoC governance can decide where protocol revenue goes, whether another token should replace MOC for discounted fees, and whether to keep using OMOC for prices and automation or change how much revenue OMOC receives.

### How the RIFPRO distribution is funded

1. **Finalize the snapshot.** Before deploying the changer, select a Rootstock block that has already been mined, take the snapshot at that block, and verify the final beneficiary list and RIFPRO allocations.
2. **Deploy the changer.** At deployment, the changer records how much RIFPRO it will require at execution and which Rootstock Labs address it will draw the funds from. It also creates the distribution contract, which fixes the beneficiary list and allocations for that deployment.
3. **Fund the address and grant permission.** After deployment, Rootstock Labs can put the agreed amount of RIFPRO in the designated funding address it controls. Before submitting the proposal, Rootstock Labs uses that same address to approve the deployed changer to spend the agreed amount. This is a transaction on the RIFPRO token contract, using `approve(changerAddress, amount)`. The funds stay at the funding address, and Rootstock Labs can move them or revoke the approval until the proposal executes.
4. **Vote and execute.** If MOC holders approve the proposal, the changer transfers governance, pulls the full RIFPRO allocation from the funding address, and activates the distribution in one transaction. MOC voters do not need to verify the balance or approval themselves. If the required RIFPRO or approval is missing at execution, or if the distribution cannot be activated, the entire transaction reverts and the governance transfer does not take effect.

If the proposal is rejected, expires, or otherwise never executes successfully, the RIFPRO remains under Rootstock Labs' control at the funding address.

### Who can claim RIFPRO and when

The snapshot counts MOC held in wallets, MOC actively staked, and MOC awaiting withdrawal from staking. Wallet and staking balances count toward the address that holds or staked them. Balances held through supported custodians or vesting contracts count toward the beneficiary specified in the snapshot rules and are counted once. The snapshot excludes the zero address, the protocol contracts that hold these balances, and any other addresses listed in the final snapshot rules.

Each beneficiary with a positive eligible MOC balance is assigned a share of the RIFPRO pool in proportion to their share of all eligible MOC. Allocations are rounded down to the smallest RIFPRO unit. Only allocations of **at least 50 RIFPRO** are claimable. This minimum is applied after shares are calculated, so omitting an allocation below 50 RIFPRO does not increase anyone else's share. The snapshot block height, beneficiary list, and allocations will be published before the changer is submitted for voting.

Eligible holders can register their claim as soon as the proposal executes. This sets aside their allocation in the distribution contract. All RIFPRO stays locked for the first 365 days after execution, then unlocks in full. A claim page will be made available in Rootstock Collective and announced as the unlock date approaches. Beneficiaries will submit and pay for their own on-chain claim transactions and can withdraw their unlocked RIFPRO to their own wallets.

Holders have 180 days after the unlock to claim before recovery becomes available. Starting 545 days after execution, only Rootstock Labs can recover unclaimed RIFPRO. New claims close when Rootstock Labs recovers those funds. RIFPRO that has already been claimed remains available for withdrawal.

## Pending definitions

- **RIFPRO amount** — How much RIFPRO Rootstock Labs will fund for eligible MOC holders.
- **Snapshot block** — Which Rootstock block will determine eligible MOC balances.
- **Snapshot exclusions and custody** — Which additional addresses to exclude and which balances held in custody or vesting to attribute to a beneficiary.
- **RIFPRO funding address** — Which Rootstock Labs wallet will hold the RIFPRO and authorize the changer to spend it.
- **RIFPRO recovery address** — Which Rootstock Labs wallet will be authorized to recover and receive unclaimed RIFPRO.
- **Initial ROC recipient** — Which Rootstock Labs wallet will receive the full ROC supply for governance participation or later distribution.

## Changer Contract

The ROC token, the new RoC Governor, and its voting contract are deployed before the migration changer. The changer is configured with the new Governor and the voting contract that controls it. Deploying the changer also creates the RIFPRO distribution contract.

Before submission, this section will list the deployed addresses of the ROC token, the new Governor, its voting contract, the changer, and the RIFPRO distribution contract. Deployment checks will verify the 365-day withdrawal lock and the additional 180 days before recovery becomes available. The final contracts will undergo an independent security review. [Migration changer source](https://github.com/money-on-chain/airdrop-roc/blob/e849f015de3475bd11d6d2f0b24a030292fbf1bd/contracts/changers/roc_governance_migration/RocGovernanceMigrationChanger.sol) · [RIFPRO distribution source](https://github.com/money-on-chain/airdrop-roc/blob/e849f015de3475bd11d6d2f0b24a030292fbf1bd/contracts/RocGovernanceAirdrop.sol)
