# RIF on Chain Governance Split

> :memo: `MIP#264901`

> :warning: **Status: `Draft`**

## Overview

Rootstock Labs proposes to move governance of RIF on Chain (RoC) from Money on Chain (MoC) to a dedicated governance system using a new ROC token, so RoC can make its own protocol and operational decisions. The proposal also redirects RoC revenue currently paid to MOC stakers to benefit users of the RIF ecosystem. If MOC holders approve the proposal and it executes successfully, eligible MOC holders will receive time-locked RIFPRO allocations funded by Rootstock Labs.

## Motivation

Rootstock Labs supports the RIF ecosystem and proposes to take responsibility for RoC governance so it can set priorities for the protocol, manage its upgrades and operating parameters, and decide how to fund the services RoC relies on. The split also gives Rootstock Labs a way to bring RIF holders and other participants into RoC governance over time by distributing ROC voting tokens.

MOC holders currently govern RoC and will decide whether to approve the transfer. Once the approved proposal executes, the new RoC governance will take over authority for the affected contracts, including decisions about protocol revenue. As part of the proposed handover, Rootstock Labs will fund a time-locked distribution of RIFPRO to eligible MOC holders, contingent on approval and successful execution.

## Proposed changes

### Give RoC its own governance

The new ROC governance token will have a fixed supply of 1 billion tokens. At deployment, the full supply will be sent to a wallet designated by Rootstock Labs. Rootstock Labs can use the tokens it holds to participate in RoC governance or transfer some to RIF holders or other parties, who could then submit and vote on RoC proposals subject to the governance rules. The voting section of the RoC dApp is intended to follow the same proposal and voting process used in the MoC dApp. MOC holders will continue to govern Money on Chain.

RoC governance will launch with the same proposal and voting timings and thresholds in use by MoC governance at the time of deployment. Those settings will stay in place while Rootstock Labs reviews how they work in practice. Any later changes will go through RoC governance.

### Powers of the new RoC governance

The new governance will have authority over the RoC protocol within the collateral limit described below.

- Change coverage parameters.
- Add new collateral buckets using only current or future Money on Chain tokens. Today those tokens are DOC, MOC, and BPRO. RBTC is ineligible as new RoC collateral.
- Add new pegged tokens.
- Change the fees RoC collects and decide who receives protocol revenue and how it is shared.
- Change vendor settings.
- Upgrade any RoC protocol contract under its authority.

### Keep existing ties to MoC and OMOC at launch

Users can continue paying fees at a discount in MOC. RoC will keep using OMOC for DOC and RIF/USD prices and for automation through TasksRunner. The only change to who receives RoC revenue at launch is the redirection of the share currently paid to MOC stakers. OMOC operators will receive their existing shares through the new gateway, and the Money on Chain Foundation will continue to receive its existing share.

After the split, the new RoC governance can decide where protocol revenue goes, whether another token should replace MOC for discounted fees, and whether to keep using OMOC for prices and automation or change how much revenue OMOC receives.

### Share RoC revenue with RIF holders

Today, the shared MOC rewards buffer receives revenue from both MoC and RoC and sends 70% of the MOC it receives to MOC stakers. After the split, RoC will pay the share that funded those staking rewards in RIF to an address specifically designated to use those funds for the benefit of RIF ecosystem users. Revenue already collected in RIF will go there directly. The share collected in MOC or DOC will be used to buy RIF through reverse auctions, creating ongoing demand for RIF as RoC earns fees. [Shared MOC rewards buffer](https://rootstock.blockscout.com/address/0xf09006E812BE98c7B18c877Af5C126629acB6cAb) · [MOC staking rewards recipient](https://rootstock.blockscout.com/address/0xB1fc9817C4ad3C40562DfF1159732d657831558A)

A new **OMOC rewards gateway** will receive the MOC that RoC sets aside for legacy OMOC services. It will send **10% to TasksRunner** and **90% to the BTC/USD oracle**. The existing RIF-to-MOC and DOC-to-MOC auctions that currently pay into the shared MOC rewards buffer will send their MOC proceeds to the gateway. MoC revenue will continue to use the existing shared buffer. [TasksRunner](https://rootstock.blockscout.com/address/0xd99a43ba443068Ea539CeB623aE24e6C9910b975) · [BTC/USD oracle](https://rootstock.blockscout.com/address/0xa288319eCb63301e21963E21EF3Ca8fb720d2672) · [RIF-to-MOC auction](https://rootstock.blockscout.com/address/0x323f6117A256E8f697Ac8d2816eb71e9B7134809) · [DOC-to-MOC auction](https://rootstock.blockscout.com/address/0x883e3433c236Abd3c301FFc9B59EA478C0C21c9a)

The percentages below are shares of the revenue received by each component.

- **RIF commission splitter V3.** Of the 50% of RIF currently sent to the RIF-to-MOC auction, **15%** will continue to that auction for OMOC and **35%** will go directly to the RIF beneficiary. [Splitter](https://rootstock.blockscout.com/address/0x6C22ff31fbdF725d30F206efFF9f8a2a11fAf948)
- **RIF commission splitter V2.** Of the approximately 33.3% of RIF currently sent to that auction, **10%** will continue to the auction for OMOC and the remaining **approximately 23.3%** will go directly to the RIF beneficiary. [Splitter](https://rootstock.blockscout.com/address/0x9C66296938d849802fFa879A20fdC11B58C55851)
- **RIFPRO and ROCR rewards buffers.** Of the 50% of MOC each buffer currently sends to the shared rewards buffer, **15%** will go to the OMOC rewards gateway and **35%** will go to a single new MOC-to-RIF auction that pays the RIF beneficiary. [RIFPRO rewards buffer](https://rootstock.blockscout.com/address/0x09A84d61c1A10f1D5fb3267DFb00D16ca0DaCC30) · [ROCR rewards buffer](https://rootstock.blockscout.com/address/0x9Ea22Ca83dD42A4b8E4C797bBcd6dFE4413EE8F8)
- **DOC commission splitter V2.** Of the approximately 33.3% of DOC currently sent to the DOC-to-MOC auction, **10%** will continue to that auction for OMOC and the remaining **approximately 23.3%** will go to a new DOC-to-RIF auction that pays the RIF beneficiary. [Splitter](https://rootstock.blockscout.com/address/0xfc5E1B8468327B60cA1C6e32672249De9a10FfDc)

### How the RIFPRO distribution is funded

1. **Finalize the snapshot.** Before deploying the changer, select a Rootstock block that has already been mined, take the snapshot at that block, and verify the final beneficiary list and RIFPRO allocations.
2. **Deploy the changer.** At deployment, the changer records how much RIFPRO it will require at execution and which Rootstock Labs address it will draw the funds from. It also creates the distribution contract.
3. **Load and lock the beneficiary list.** The deployment script uses the deployer’s wallet to add the verified addresses, snapshot balances, and allocations to the distribution contract in batches. The deployer can correct mistaken entries before the list is locked. The script permanently locks the list once the loaded allocations match the reviewed list and add up to the full RIFPRO amount. This happens before the proposal is submitted for voting.
4. **Fund the address and grant permission.** After deployment, Rootstock Labs can put the agreed amount of RIFPRO in the designated funding address it controls. Before submitting the proposal, Rootstock Labs uses that same address to approve the deployed changer to spend the agreed amount. This is a transaction on the RIFPRO token contract, using `approve(changerAddress, amount)`. The funds stay at the funding address, and Rootstock Labs can move them or revoke the approval until the proposal executes.
5. **Vote and execute.** If MOC holders approve the proposal, the changer updates the revenue routes, transfers governance, pulls the full RIFPRO allocation from the funding address, and activates the distribution in one transaction. If the beneficiary list has not been locked, the required funding or approval is missing, or the distribution cannot be activated, the entire transaction reverts.

If the proposal is rejected, expires, or otherwise never executes successfully, the RIFPRO remains under Rootstock Labs' control at the funding address.

### Who can withdraw RIFPRO and when

The snapshot counts MOC held in wallets, MOC actively staked, and MOC awaiting withdrawal from staking. Wallet and staking balances count toward the address that holds or staked them. Balances held through supported custodians or vesting contracts count toward the beneficiary specified in the snapshot rules and are counted once. The snapshot excludes the zero address, the protocol contracts that hold these balances, and any other addresses listed in the final snapshot rules.

Anyone with a combined eligible balance of **at least 1,000 MOC** at the snapshot block qualifies. The beneficiaries share **100% of the RIFPRO deposited for the distribution**, in proportion to their eligible MOC balances. Any RIFPRO left over from rounding goes to beneficiaries with the largest fractional shares. The snapshot block height, beneficiary list, and allocations will be published before the changer is submitted for voting.

All RIFPRO stays locked for the first 365 days after execution, then unlocks in full. Each beneficiary can withdraw their full allocation directly to their own wallet in one transaction. A withdrawal page will be made available in Rootstock Collective and announced as the unlock date approaches.

Holders have two years after the unlock to withdraw before recovery becomes available. Starting 1,095 days after execution, only Rootstock Labs can recover any RIFPRO that has yet to be withdrawn. Recovery closes withdrawals. If every beneficiary withdraws their full allocation within those two years, Rootstock Labs will have nothing to recover.

## Pending definitions

- **RIFPRO amount** — How much RIFPRO Rootstock Labs will fund for eligible MOC holders.
- **Snapshot block** — Which Rootstock block will determine eligible MOC balances.
- **Snapshot exclusions and custody** — Which additional addresses to exclude and which balances held in custody or vesting to attribute to a beneficiary.
- **RIFPRO funding address** — Which Rootstock Labs wallet will hold the RIFPRO and authorize the changer to spend it.
- **RIFPRO recovery address** — Which Rootstock Labs wallet will be authorized to recover and receive unclaimed RIFPRO.
- **Initial ROC recipient** — Which Rootstock Labs wallet will receive the full ROC supply for governance participation or later distribution.
- **RIF revenue beneficiary** — Which address will receive and use the redirected RIF revenue to benefit RIF ecosystem users.
- **Collateral eligibility authority** — Who will recognize future Money on Chain tokens as eligible and who will be responsible for keeping the collateral limit in force through protocol upgrades.

## Changer Contract

The ROC token, the new RoC Governor, and its voting contract are deployed before the migration changer. The `RocGovernanceRevenueMigrationChanger` is configured with the new Governor and the voting contract that controls it. The deployment also sets up the OMOC rewards gateway, the new MOC-to-RIF and DOC-to-RIF auctions, and the RIFPRO distribution contract. The changer registers the new revenue tasks with TasksRunner when it executes.

Before submission, this section will list the deployed addresses and verified source code for the governance, revenue, and RIFPRO distribution contracts, along with the approved RIF beneficiary address configured in the changer. Deployment checks will verify the beneficiary list, the revenue routes, the 365-day withdrawal lock, and the two years from unlock until recovery becomes available. The final contracts will undergo an independent security review.

The current changer hands over control of the contract that adds collateral buckets. That contract leaves collateral selection to governance. Enforcing the Money on Chain token limit on-chain will require a rule that stays in force through future upgrades.
