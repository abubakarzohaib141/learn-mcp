import type { TenantDatabase } from "./database";
import type { TenantContext } from "./tenant";

type HyperdriveBindings = Partial<Record<TenantContext["databaseBinding"], Pick<Hyperdrive, "connectionString">>>;

export function tenantDatabase(context: TenantContext, bindings: HyperdriveBindings): TenantDatabase {
  // Select from known bindings only. A missing enterprise binding must never fall back to shared.
  const hyperdrive = context.tier === "shared" && context.databaseBinding === "HYPERDRIVE"
    ? bindings.HYPERDRIVE
    : context.tier === "enterprise" && context.databaseBinding === "HYPERDRIVE_ENTERPRISE"
      ? bindings.HYPERDRIVE_ENTERPRISE
      : undefined;
  if (!hyperdrive?.connectionString) {
    throw new Error("The company database is unavailable.");
  }
  return { organizationId: context.orgId, connectionString: hyperdrive.connectionString };
}
