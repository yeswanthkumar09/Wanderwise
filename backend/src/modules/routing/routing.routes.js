import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import * as routingController from './routing.controller.js';
import {
  calculateRouteValidation,
  routeMatrixValidation,
} from './routing.validation.js';

export function createRoutingRouter() {
  const router = Router();
  router.use(authenticate);

  router.post(
    '/calculate',
    validateRequest(calculateRouteValidation),
    routingController.calculateRoute
  );
  router.post(
    '/matrix',
    validateRequest(routeMatrixValidation),
    routingController.calculateRouteMatrix
  );

  return router;
}
