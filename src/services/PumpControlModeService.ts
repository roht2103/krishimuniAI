import { buildModeUrl, buildStatusUrl, PumpControlSource } from '../config/nodeMcuConfig';
import { EBullConnectionService, getEBullConnectionService } from './EBullConnectionService';
import { NativeSeverityResponse } from './NodeMcuWifiBridge';

interface ControlSourceResponse {
  ok?: unknown;
  success?: unknown;
  controlSource?: unknown;
}

const parseControlSource = (response: NativeSeverityResponse): PumpControlSource => {
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error('E-Bull did not acknowledge the control mode request.');
  }

  let body: ControlSourceResponse;
  try {
    body = JSON.parse(response.body) as ControlSourceResponse;
  } catch {
    throw new Error('E-Bull returned an invalid control mode response.');
  }

  if (!(body.ok === true || body.success === true)
    || (body.controlSource !== 'potentiometer' && body.controlSource !== 'app')) {
    throw new Error('E-Bull did not report a valid pump control source.');
  }
  return body.controlSource;
};

export class PumpControlModeService {
  constructor(private readonly connection: EBullConnectionService = getEBullConnectionService()) {}

  getSource = async (): Promise<PumpControlSource> => {
    const response = await this.connection.sendRequest(buildStatusUrl());
    return parseControlSource(response);
  };

  selectSource = async (source: PumpControlSource): Promise<void> => {
    const response = await this.connection.sendRequest(buildModeUrl(source));
    const selectedSource = parseControlSource(response);
    if (selectedSource !== source) {
      throw new Error(`E-Bull did not switch to ${source} control.`);
    }
  };
}

let sharedPumpControlModeService: PumpControlModeService | undefined;

export const getPumpControlModeService = (): PumpControlModeService =>
  (sharedPumpControlModeService ??= new PumpControlModeService());
