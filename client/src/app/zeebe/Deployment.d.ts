/**
 * A deployed resource as the c8ctl adapter returns it: the cluster's response
 * plus the fields of the former gRPC response that the renderer reads.
 */
export interface DeployedResource {
  processDefinition?: object | null;
  decisionDefinition?: object | null;
  decisionRequirements?: {
    decisionRequirementsId: string;
    decisionRequirementsName: string;
    dmnDecisionRequirementsId: string;
    dmnDecisionRequirementsName: string;
  } | null;
  form?: object | null;
  resource?: object | null;
  process?: {
    bpmnProcessId: string;
    version: number;
    processDefinitionKey: string;
    resourceName: string;
    tenantId?: string;
  };
  decision?: {
    decisionId: string;
    dmnDecisionId: string;
    dmnDecisionName: string;
    dmnDecisionRequirementsId: string;
    decisionKey: string;
  };
}

export interface DeploymentResponse {
  key: string;
  deploymentKey: string;
  tenantId?: string;
  deployments: DeployedResource[];
}

export interface DeploymentResult {
  success: boolean;
  response: DeploymentResponse;
}

export interface AbstractEndpoint {
  id: string;
  url: string;
  name?: string;
  tenantId?: string;
  operateUrl?: string;
  tasklistUrl?: string;
}

export interface SelfHostedNoAuthEndpoint extends AbstractEndpoint {
  type: 'selfHosted';
  contactPoint: string;
}

export interface SelfHostedBasicAuthEndpoint extends AbstractEndpoint {
  type: 'basic';
  contactPoint: string;
  basicAuthUsername: string;
  basicAuthPassword: string;
}

export interface SelfHostedOAuthEndpoint extends AbstractEndpoint {
  type: 'oauth';
  contactPoint: string;
  oauthURL: string;
  audience: string;
  clientId: string;
  clientSecret: string;
  scope?: string;
}

export interface CamundaCloudEndpoint extends AbstractEndpoint {
  type: 'camundaCloud';
  camundaCloudClusterId: string;
  camundaCloudClientId: string;
  camundaCloudClientSecret: string;
}

export type Endpoint =
  | SelfHostedNoAuthEndpoint
  | SelfHostedBasicAuthEndpoint
  | SelfHostedOAuthEndpoint
  | CamundaCloudEndpoint;

export type DeploymentConfig = {
  context: 'deploymentTool' | 'taskTesting';
  endpoint: Endpoint;
};

export type ResourceConfig = {
  path: string;
  type: 'bpmn' | 'dmn' | 'form' | 'rpa';
};
