/**
 * Future IoT Service Interface.
 * Potential endpoint: /api/iot/data
 * Expected data: student_id, session_id, timestamp, temperature, light_level, noise_level
 */
export class IoTService {
  async ingestData(data) { throw new Error('Not implemented'); }
  async getEnvironmentData(sessionId) { throw new Error('Not implemented'); }
}
