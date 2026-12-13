import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// The server suites boot Postgres in parallel with these, so the 1s default for findBy queries is too tight.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
