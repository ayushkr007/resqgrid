import { AppError } from '@resqgrid/contracts';
import type { Config } from '../config';

/**
 * Sends OTP codes. Only the `demo` sender exists for the hackathon: it sends nothing and the API
 * returns the code as `demoOtp` (DEMO_MODE only). A real sender (MSG91 or a government gateway,
 * after DLT registration) plugs in here for the pilot. The code is never logged.
 */
export interface SmsSender {
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

const demoSender: SmsSender = {
  async sendOtp() {
    /* intentionally nothing: the code is shown on screen in demo mode */
  },
};

export function smsSender(cfg: Config): SmsSender {
  if (cfg.SMS_PROVIDER === 'demo' || cfg.DEMO_MODE) return demoSender;
  return {
    async sendOtp() {
      throw new AppError('SERVER', 'SMS provider not configured');
    },
  };
}
