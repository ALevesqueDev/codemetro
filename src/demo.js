/**
 * `codemetro --demo`: a made-up online shop (a React front end and a Python API) with realistic
 * imports. Try codemetro anywhere, and take screenshots that show no real code.
 */
import { posix } from 'node:path';

/** Each file and the files it imports. */
const PROJECT = {
  'src/main.tsx': ['src/App', 'src/store/index', 'src/utils/analytics'],
  'src/App.tsx': ['src/pages/Home', 'src/pages/Product', 'src/pages/Cart', 'src/pages/Checkout', 'src/pages/Account', 'src/pages/Login', 'src/pages/Orders', 'src/pages/NotFound', 'src/components/Header', 'src/components/Footer', 'src/hooks/useAuth'],
  'src/api/client.ts': ['src/api/errors', 'src/utils/storage'],
  'src/api/errors.ts': [],
  'src/api/auth.ts': ['src/api/client', 'src/utils/storage'],
  'src/api/products.ts': ['src/api/client'],
  'src/api/orders.ts': ['src/api/client', 'src/utils/money'],
  'src/api/cart.ts': ['src/api/client', 'src/utils/money'],
  'src/api/payments.ts': ['src/api/client', 'src/api/errors', 'src/utils/money'],
  'src/api/users.ts': ['src/api/client'],
  'src/components/Header.tsx': ['src/components/SearchBar', 'src/components/Avatar', 'src/hooks/useCart', 'src/hooks/useAuth'],
  'src/components/Footer.tsx': ['src/utils/format'],
  'src/components/Button.tsx': [],
  'src/components/Modal.tsx': ['src/components/Button'],
  'src/components/Price.tsx': ['src/utils/money', 'src/utils/format'],
  'src/components/Rating.tsx': [],
  'src/components/ProductCard.tsx': ['src/components/Price', 'src/components/Rating', 'src/components/Button', 'src/hooks/useCart'],
  'src/components/ProductGrid.tsx': ['src/components/ProductCard'],
  'src/components/CartDrawer.tsx': ['src/components/Price', 'src/components/Button', 'src/hooks/useCart'],
  'src/components/SearchBar.tsx': ['src/hooks/useDebounce', 'src/api/products'],
  'src/components/Avatar.tsx': [],
  'src/components/Toast.tsx': ['src/hooks/useToast'],
  'src/pages/Home.tsx': ['src/components/ProductGrid', 'src/hooks/useFetch', 'src/api/products'],
  'src/pages/Product.tsx': ['src/components/Price', 'src/components/Rating', 'src/components/Button', 'src/hooks/useCart', 'src/hooks/useFetch', 'src/api/products'],
  'src/pages/Cart.tsx': ['src/components/CartDrawer', 'src/components/Price', 'src/hooks/useCart'],
  'src/pages/Checkout.tsx': ['src/components/Price', 'src/components/Button', 'src/components/Modal', 'src/hooks/useCart', 'src/api/payments', 'src/utils/validate', 'src/utils/money'],
  'src/pages/Account.tsx': ['src/components/Avatar', 'src/hooks/useAuth', 'src/api/users', 'src/utils/dates'],
  'src/pages/Login.tsx': ['src/components/Button', 'src/hooks/useAuth', 'src/utils/validate'],
  'src/pages/Orders.tsx': ['src/components/Price', 'src/hooks/useFetch', 'src/api/orders', 'src/utils/dates'],
  'src/pages/NotFound.tsx': ['src/components/Button'],
  'src/hooks/useCart.ts': ['src/store/cartSlice', 'src/api/cart', 'src/hooks/useToast'],
  'src/hooks/useAuth.ts': ['src/store/userSlice', 'src/api/auth'],
  'src/hooks/useFetch.ts': ['src/api/client'],
  'src/hooks/useDebounce.ts': [],
  'src/hooks/useToast.ts': [],
  'src/store/index.ts': ['src/store/cartSlice', 'src/store/userSlice', 'src/store/productsSlice'],
  'src/store/cartSlice.ts': ['src/utils/money', 'src/utils/storage'],
  'src/store/userSlice.ts': ['src/utils/storage'],
  'src/store/productsSlice.ts': ['src/api/products'],
  'src/utils/format.ts': [],
  'src/utils/money.ts': ['src/utils/format'],
  'src/utils/validate.ts': [],
  'src/utils/dates.ts': ['src/utils/format'],
  'src/utils/analytics.ts': ['src/utils/storage'],
  'src/utils/storage.ts': [],
  'tests/cart.test.ts': ['src/store/cartSlice', 'src/utils/money'],
  'tests/money.test.ts': ['src/utils/money'],
  'tests/checkout.test.tsx': ['src/pages/Checkout', 'src/api/payments'],
  'tests/api.test.ts': ['src/api/client', 'src/api/errors'],
  'tests/validate.test.ts': ['src/utils/validate'],
  'server/__init__.py': [],
  'server/app.py': ['.routes', '.db', '.auth'],
  'server/db.py': ['.config'],
  'server/config.py': [],
  'server/auth.py': ['.db', '.models'],
  'server/models.py': ['.db'],
  'server/routes.py': ['.models', '.auth', '.payments', '.emails'],
  'server/payments.py': ['.models', '.config'],
  'server/emails.py': ['.config'],
  'server/tests/test_payments.py': ['server.payments', 'server.models'],
  'server/tests/test_auth.py': ['server.auth'],
};

/** @returns {Map<string, string>} path → generated source code */
export function demoSources() {
  const sources = new Map();
  for (const [path, imports] of Object.entries(PROJECT)) {
    const name = posix.basename(path).replace(/\..*$/, '');
    let code;
    if (path.endsWith('.py')) {
      code = imports.map((m) => (m.startsWith('.') ? `from ${m} import ${m.slice(1)}` : `import ${m}`)).join('\n');
      code += `\n\n\ndef ${name.replace(/\W/g, '_')}():\n    """Part of the demo shop."""\n    return None\n`;
    } else {
      code = imports.map((target) => {
        let spec = posix.relative(posix.dirname(path), target);
        if (!spec.startsWith('.')) spec = `./${spec}`;
        return `import ${posix.basename(target).replace(/\W/g, '')} from '${spec}';`;
      }).join('\n');
      code += `\n\nexport default function ${name.replace(/\W/g, '')}() {\n  return null;\n}\n`;
    }
    sources.set(path, code);
  }
  return sources;
}
