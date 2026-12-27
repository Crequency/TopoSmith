/**
 * @toposmith/anvil — 推演内核
 *
 * 纯 TypeScript，零 DOM / 零 React 依赖，可在 Node 下直接测试。
 * 依赖方向：web → engine → catalog → schema（docs/04-architecture.md §1）。
 */

/* World 与派生模型 */
export {
  LAN_BRIDGE_VLAN,
  bridgesLanPorts,
  buildWorld,
  describeAddress,
  isL2Forwarder,
  isLanSidePort,
  negotiateLink,
  subnetText,
} from './model';
export type {
  Address,
  DerivedLink,
  LinkEnd,
  LinkIssue,
  World,
} from './model';

/* 图查询助手 */
export {
  addressesOf,
  findAddressByIp,
  firstConnectedPortId,
  firstLinkOfPort,
  linksOfPort,
  otherEnd,
  portKey,
  portOf,
  primaryAddress,
} from './graph';

/* IPv4 工具 */
export * from './ip';

/* 二层 / 三层 */
export {
  broadcastDomain,
  domainDeviceNames,
  findAddressInDomain,
  linkedPortCount,
} from './l2/domain';
export type { DomainEntry } from './l2/domain';
export { MAX_REPORTED_LOOPS, detectL2Loops, scanL2Loops, stormSaturationText } from './l2/loop';
export type { L2Loop, LoopPort, LoopScan } from './l2/loop';
export { describeRouteTable, lookupRoute, routingTable } from './l3/routing';
export type { RouteEntry, RouteKind } from './l3/routing';

/* 地址分配与 DNS */
export { formatDistanceM, measureWireless } from './wireless';
export type { ChannelUsage, MeasuredSignal, SignalQuality, WirelessMeasurement } from './wireless';
export { SITE_WIRELESS_NOTES, measureSiteWireless } from './site-wireless';
export type { SitePenetration, SiteWirelessPath } from './site-wireless';
export { dhcpLease } from './dhcp';
export type { LeaseAddress, LeaseAttempt } from './dhcp';
export { DNS_DEFAULT_TTL, chainToHops, resolveName } from './dns';
export type {
  DnsCacheEntry,
  DnsChainHop,
  DnsResolution,
  DnsResolveOptions,
  DnsSessionCache,
} from './dns';

/* 四类诊断 */
export { bandwidth, dnsPath, pathTrace, ping, trace } from './diag';
export type { TraceResult } from './diag';
export { mkStep, REASON_TITLE } from './diag';
export type { ReasonCode } from './diag';
export type { BandwidthMetrics, DiagResult, DiagStep, Hop, StepLevel } from './diag';

/* 批量可达性矩阵（FR-21） */
export { MAX_BATCH_PAIRS, batchReachability } from './diag';
export type {
  BatchCell,
  BatchDeviceRef,
  BatchFailureGroup,
  BatchMatrix,
  BatchMatrixOutcome,
  BatchMatrixRejection,
  BatchTargetRef,
} from './diag';

/* 场景对比（FR-89）：改动前后 diff 与可达性影响 */
export { diffScenarios, compareReachability } from './diff';
export type {
  CableDiff,
  CableField,
  DeviceDiff,
  DeviceField,
  PairImpact,
  ReachabilityImpact,
  ReachabilityImpactOutcome,
  ReachabilityTransition,
  ScenarioDiff,
} from './diff';

/* 教学判分（FR-90）：把期望结论写成断言，跑一遍引擎逐条比对 */
export { runExam } from './exam';
export type { ExamAssertion, ExamOutcome, ExamResult } from './exam';
