import type { DataProvider } from "../provider/provider";

// Sync describes an item before reading it, so a test that syncs an item id
// outside the fake provider's fixtures needs that item to exist.
export function describingAnyItem(provider: DataProvider): DataProvider {
  return {
    name: provider.name,
    async authenticate(credentials, options) {
      const real = await provider.authenticate(credentials, options);
      if (real.status !== "ok") {
        return real;
      }
      const client = real.client;
      return {
        status: "ok",
        client: {
          describeConnection: async (providerItemId) => {
            const described = await client.describeConnection(providerItemId);
            return described.status === "ok"
              ? described
              : {
                  status: "ok",
                  connection: {
                    providerItemId,
                    institutionName: "Banco Fixture",
                    institutionProviderId: "601",
                    lastUpdatedAt: null,
                    needsReauthorization: false,
                    isUpdating: false,
                  },
                };
          },
          listAccounts: (providerItemId) => client.listAccounts(providerItemId),
          listInvestmentPositions: (providerItemId) =>
            client.listInvestmentPositions(providerItemId),
          listTransactionsSince: (account, since) => client.listTransactionsSince(account, since),
          listTransactionsCreatedSince: (account, since) =>
            client.listTransactionsCreatedSince(account, since),
          findTransactions: (account, ids) => client.findTransactions(account, ids),
        },
      };
    },
  };
}
