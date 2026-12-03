import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Sem `globals: true` o Testing Library não limpa o DOM sozinho; sem isso, renders de testes anteriores vazam.
afterEach(() => cleanup());
