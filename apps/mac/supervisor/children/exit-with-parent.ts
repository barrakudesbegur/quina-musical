// Preloaded into every child the supervisor forks (`node --import`): when the supervisor goes, its IPC channel
// closes and the child exits with it, so no relay or link is ever left running alone (plan §1.4). The channel
// itself never keeps the child alive.
process.channel?.unref();
process.on('disconnect', () => process.exit(0));
