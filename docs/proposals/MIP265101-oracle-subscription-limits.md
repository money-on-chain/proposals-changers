# Oracle Subscription Limits, Global Registration Cap, and Quorum Protection

> :memo: `MIP#265101`

> :warning: **Status: `Draft`**

## Overview

This proposal upgrades OMOC's `OracleManager`, `BTC/USD` and `RIF/USD` `CoinPairPrice` feeds, and `TasksRunner` to strengthen oracle stake competition and protect round quorum integrity. It introduces governed setters for minimum subscription stake and subscription/round caps, adds a global top-N oracle registration cap on `OracleManager` with safe deferred removal for oracles in active rounds, and includes the join-lock protection against subscribe-and-withdraw quorum toggling.

## Motivation

Low minimum stake requirements and high subscription caps allow a low-stake node to enter a coin pair or `TasksRunner` without outbidding existing honest operators—especially on feeds with free subscription slots. Raising the minimum stake and tightening subscription limits at both the `OracleManager` and per-feed (`CoinPairPrice` / `TasksRunner`) levels ensures new entrants must commit meaningful MOC stake and compete on stake against existing operators.

Additionally, an oracle that subscribes mid-round and immediately withdraws below the minimum stake could toggle quorum within a short window. Enforcing a join lock before withdrawal below minimum stake closes this vector without affecting normal round transitions.

## Proposed Changes

### 1. Upgrade `OracleManager` with governed limits and global top-N registration

- Adds governed setters `setMinCPSubscriptionStake(uint256)`, `setMaxEligibleOracles(uint256)` (always `> 0`), and `setEligibleOracles(address[])`.
- Introduces a separate `eligibleOracles` set strictly bounded by `maxEligibleOracles` and initialized from the changer's `initialEligibleOracles` parameter. `subscribeToCoinPair` always requires membership in `eligibleOracles` (and `RoundManager.subscribe` enforces `stake >= minCPSubscriptionStake`).
- If `eligibleOracles` is full:
  - Priority 1: if any eligible oracle is not subscribed to any coin pair and its 1-day registration grace period (`REGISTRATION_GRACE_PERIOD`) has elapsed, the lowest-staked idle oracle is evicted to free the slot when the new registrant has `stake >= minCPSubscriptionStake` (or strictly more stake than the idle oracle).
  - Priority 2: otherwise (all eligible oracles are subscribed or still within their 1-day grace period), the lowest-staked eligible oracle is evicted only if the new registrant has strictly more stake.
- In both cases, the evicted oracle is removed from `eligibleOracles` and unsubscribed from all coin pairs, while its identity remains in `registeredOracles` so any active round completes uninterrupted. A displaced registered oracle can re-enter `eligibleOracles` by topping up stake and calling `Staking.registerOracle` again (or remove its identity via `removeOracle` once no longer in an active round).
- Exposes `getMinEligibleOracleStake()` to query the current minimum stake among eligible oracles.
- Limits oracle signing address rotations (`setOracleAddress` and re-registration with a new `oracleAddr`) to at most `3` changes per `30`-day window (`MAX_ORACLE_ADDRESS_CHANGES`, `ORACLE_ADDRESS_CHANGE_WINDOW`, queryable via `getOracleAddressChangeInfo(address)`), and rejects `address(0)` as an oracle address (authorized governance changers remain exempt from the rate limit).

### 2. Upgrade `CoinPairPrice` (`BTC/USD`, `RIF/USD`) and `TasksRunner`

- Adds governed setters `setMaxSubscribedOraclesPerRound(uint256)` and `setMaxOraclesPerRound(uint256)` in `RoundManager`, and `setMinOraclesPerRound(uint256)`, `addEmergencyPublishWhitelist(address)`, `removeEmergencyPublishWhitelist(address)`, and `isEmergencyPublishWhitelisted(address)` in `CoinPairPrice`.
- Optimizes gas on price publications and task executions by avoiding redundant `SSTORE` writes to `lastSignedRoundByOracle` / `missedSignatureRoundsByOracle` after an oracle's first signature in a round, caching storage references in the signature verification loop, and failing stale `publishPriceWithExpiration` transactions before external calls.
- Includes quorum-toggle withdrawal protection (`joinedAtBlock`), preventing an oracle that joined an active round mid-round from leaving the current round via withdrawal before the join lock expires (unless the round is ready to switch or the round is below `minOraclesPerRound`).

### 3. Apply new subscription limits via governance

Through the `MIP265101OracleSubscriptionLimits` changer contract (configured via Ignition parameters for `rskMainnet` and `rskTestnet`):

- Updates `minCPSubscriptionStake` (`800,000 MOC` on RSK Mainnet), `maxEligibleOracles` (`15`), and `eligibleOracles` on `OracleManager`. The `initialEligibleOracles` list is automatically populated in the changer constructor from the union of currently subscribed oracles across `BTC/USD`, `RIF/USD`, and `TasksRunner` meeting `minCPSubscriptionStake` (top `maxEligibleOracles` by stake), can be previewed via `computeInitialEligibleOracles()`, and can be permissionlessly refreshed prior to execution via `refreshInitialEligibleOracles()`.
- Updates `maxSubscribedOraclesPerRound` (`12`) and `maxMissedSigRounds` (`3` rounds) on `BTC/USD`, `RIF/USD`, and `TasksRunner`, and caches `minOraclesPerRound` locally on `BTC/USD` and `RIF/USD`.
- Automatically prunes any subscriber across the 3 feeds that is not in `eligibleOracles` or has stake below `minCPSubscriptionStake` at execution time.
- Dewhitelists the emergency price feeder (`emergencyPriceFeeder`) from `BTC/USD` and `RIF/USD` `CoinPairPrice`.

> [!WARNING]
> Before executing this proposal, preview `computeInitialEligibleOracles()` and call `refreshInitialEligibleOracles()` if any legitimate oracle joined or left between deployment and execution.

## Expected Outcome

Only oracles meeting the updated minimum stake and global top-N stake threshold can register and subscribe to OMOC feeds and `TasksRunner`. Existing active rounds continue operating without disruption during upgrades or global evictions, and short-window subscribe-and-withdraw quorum toggling is prevented.

---

## Changer Contract

| Contract                            | Network     | Address |
| ----------------------------------- | ----------- | ------- |
| `MIP265101OracleSubscriptionLimits` | RSK Mainnet | TBD     |
| `MIP265101OracleSubscriptionLimits` | RSK Testnet | TBD     |

## Upgraded Contracts

| Contract                    | Role                               | Proxy (RSK Mainnet)                          |
| --------------------------- | ---------------------------------- | -------------------------------------------- |
| `OracleManager`             | Global oracle registry & min stake | `0x64A5634b2d1f17DC7C4765aAcD222f8e9Eb7712C` |
| `CoinPairPrice` (`BTC/USD`) | BTC/USD price feed                 | `0xa288319eCb63301e21963E21EF3Ca8fb720d2672` |
| `CoinPairPrice` (`RIF/USD`) | RIF/USD price feed                 | `0xaFb1B8C320ACc776c1279bcDB24Ab8F84aB727A4` |
| `TasksRunner`               | Decentralized task execution       | `0xd99a43ba443068Ea539CeB623aE24e6C9910b975` |
