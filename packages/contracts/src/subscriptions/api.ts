import type {
  SubscriptionCancelAuthInput,
  SubscriptionImportLocalInput,
  SubscriptionImportManualInput,
  SubscriptionRefreshModelsInput,
  SubscriptionRefreshQuotaInput,
  SubscriptionRemoveAccountInput,
  SubscriptionScanLocalInput,
  SubscriptionUpdateAccountInput,
  SubscriptionSetAccountEnabledInput,
  SubscriptionSetDefaultModelInput,
  SubscriptionSetModelEnabledInput,
  SubscriptionSetPrimaryAccountInput,
  SubscriptionStartAuthInput,
  SubscriptionSubmitAuthCallbackInput
} from "./commands";
import type {
  SubscriptionCancelAuthResult,
  SubscriptionNetworkDiagnosisResult,
  SubscriptionScanLocalResult,
  SubscriptionSettingsSnapshot,
  SubscriptionStartAuthResult,
  SubscriptionSubmitAuthCallbackResult
} from "./schemas";

export interface SubscriptionsPreloadApi {
  getState(): Promise<SubscriptionSettingsSnapshot>;
  startAuth(
    input: SubscriptionStartAuthInput
  ): Promise<SubscriptionStartAuthResult>;
  cancelAuth(
    input: SubscriptionCancelAuthInput
  ): Promise<SubscriptionCancelAuthResult>;
  submitAuthCallback(
    input: SubscriptionSubmitAuthCallbackInput
  ): Promise<SubscriptionSubmitAuthCallbackResult>;
  diagnoseNetwork(): Promise<SubscriptionNetworkDiagnosisResult>;
  scanLocal(
    input?: SubscriptionScanLocalInput
  ): Promise<SubscriptionScanLocalResult>;
  importLocal(
    input: SubscriptionImportLocalInput
  ): Promise<SubscriptionSettingsSnapshot>;
  importManual(
    input: SubscriptionImportManualInput
  ): Promise<SubscriptionSettingsSnapshot>;
  setPrimaryAccount(
    input: SubscriptionSetPrimaryAccountInput
  ): Promise<SubscriptionSettingsSnapshot>;
  updateAccount(
    input: SubscriptionUpdateAccountInput
  ): Promise<SubscriptionSettingsSnapshot>;
  setAccountEnabled(
    input: SubscriptionSetAccountEnabledInput
  ): Promise<SubscriptionSettingsSnapshot>;
  removeAccount(
    input: SubscriptionRemoveAccountInput
  ): Promise<SubscriptionSettingsSnapshot>;
  refreshQuota(
    input?: SubscriptionRefreshQuotaInput
  ): Promise<SubscriptionSettingsSnapshot>;
  refreshModels(
    input?: SubscriptionRefreshModelsInput
  ): Promise<SubscriptionSettingsSnapshot>;
  setModelEnabled(
    input: SubscriptionSetModelEnabledInput
  ): Promise<SubscriptionSettingsSnapshot>;
  setDefaultModel(
    input: SubscriptionSetDefaultModelInput
  ): Promise<SubscriptionSettingsSnapshot>;
}
