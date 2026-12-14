// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // As telas buscam dados da API ao abrir (useEffect/useFocusEffect -> load()), e o load
      // liga o indicador de carregamento antes do await. A regra acusa esse padrão de busca,
      // que é intencional aqui.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
]);
