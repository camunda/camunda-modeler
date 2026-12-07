import { DeploymentConfig } from '../deployment-plugin/types';

export interface StartInstanceResponse {
  processInstanceKey: string;
  processDefinitionKey: string;
  processDefinitionId: string;
  processDefinitionVersion: number;
  tenantId?: string;
}

export interface StartInstanceResult {
  success: boolean;
  response: StartInstanceResponse;
}

export interface StartInstanceConfig extends DeploymentConfig {
  variables: Record<string, any>;
  businessId?: string;
}