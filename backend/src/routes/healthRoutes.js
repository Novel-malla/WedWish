import { Router } from 'express';

export const createHealthRouter = () => {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'wedwish-api',
      timestamp: new Date().toISOString()
    });
  });

  return router;
};
