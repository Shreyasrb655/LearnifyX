/**
 * Future ML Service Interface.
 * Implementations: KNNModel, GRUModel, TransformerModel, etc.
 */
export class MLService {
  async predict(input) { throw new Error('MLService.predict() not implemented'); }
  async train(data) { throw new Error('MLService.train() not implemented'); }
  async getModelInfo() { throw new Error('MLService.getModelInfo() not implemented'); }
}
