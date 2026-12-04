import type { FastifyInstance } from 'fastify';
import { registerSimulation } from '../../services/simulation.js';

export function registerSimulationRoutes(app: FastifyInstance) {
  registerSimulation(app);
}
