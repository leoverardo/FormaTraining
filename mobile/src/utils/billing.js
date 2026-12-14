import { Platform } from 'react-native';

/**
 * As lojas (App Store e Google Play) não permitem vender assinatura de software
 * no app com pagamento externo, nem botões ou links que levem a esse pagamento.
 * Por isso, nos apps nativos a assinatura da plataforma e o cadastro pago de personal
 * ficam só no site. No navegador (e em builds de teste com
 * EXPO_PUBLIC_ALLOW_EXTERNAL_CHECKOUT=true) o fluxo completo continua disponível.
 *
 * A contratação de serviços de um personal pelo aluno (página pública) não entra aqui:
 * é um serviço prestado por uma pessoa, que as lojas permitem pagar fora delas.
 */
export const canPurchasePlatformPlan =
  Platform.OS === 'web' || process.env.EXPO_PUBLIC_ALLOW_EXTERNAL_CHECKOUT === 'true';

export const SITE_ONLY_MESSAGE =
  'A contratação e a troca de plano são feitas pela sua conta no site do Forma Training.';
