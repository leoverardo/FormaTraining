import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, Minus, Plus, TrendingUp } from 'lucide-react-native';
import { Button, EmptyState, Loading, Row, Screen, Section, Title, Txt } from '../../components/ui';
import { ProgressForm, ProgressRecord, fmt } from '../../components/Progress';
import { progressService } from '../../services/progressService';
import { apiErrorMessage } from '../../services/api';
import { formatCalendarDate } from '../../utils/format';
import { confirmAction } from '../../utils/confirm';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const diffFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });

export default function StudentProgress() {
  const t = useTheme();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await progressService.getOwn();
      setRecords(r.data.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const [latest, previous] = records;
  const highlights = useMemo(() => {
    if (!latest) return [];
    return [
      ['Peso', 'weight', 'kg'],
      ['Cintura', 'waist', 'cm'],
      ['Gordura corporal', 'bodyFatPercentage', '%'],
      ['Abdômen', 'abdomen', 'cm'],
    ]
      .filter(([, field]) => latest[field] != null)
      .map(([label, field, unit]) => {
        const diff = previous?.[field] != null ? Number(latest[field]) - Number(previous[field]) : null;
        return { label, unit, current: latest[field], diff: diff != null && Math.abs(diff) < 0.05 ? 0 : diff };
      });
  }, [latest, previous]);

  const create = async (payload) => {
    try {
      await progressService.createOwn(payload);
      setAdding(false);
      await load();
    } catch (err) {
      showAlert('Progresso', apiErrorMessage(err, 'Erro ao salvar o registro.'));
    }
  };

  const remove = (id) => confirmAction('Remover registro', 'Deseja remover este registro de progresso?', async () => {
    try {
      await progressService.deleteOwn(id);
      setRecords((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      showAlert('Progresso', apiErrorMessage(err));
    }
  });

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title
        subtitle={latest ? `Última atualização: ${formatCalendarDate(latest.progressDate)}` : 'Seu histórico de peso e medidas'}
        right={!adding ? <Button size="sm" title="Registrar" icon={Plus} onPress={() => setAdding(true)} /> : null}
      >
        Progresso
      </Title>

      {adding ? <ProgressForm onSubmit={create} onCancel={() => setAdding(false)} /> : null}

      {records.length === 0 && !adding ? (
        <EmptyState
          icon={TrendingUp}
          title="Nenhum registro ainda"
          description="Comece a registrar seu peso e medidas para acompanhar sua evolução."
        />
      ) : null}

      {highlights.length > 0 ? (
        <Section
          title="Últimas medidas"
          description={previous ? `Variação desde ${formatCalendarDate(previous.progressDate)}` : 'Seu primeiro registro é o ponto de partida.'}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
            {highlights.map((item) => {
              const Icon = item.diff > 0 ? ArrowUpRight : item.diff < 0 ? ArrowDownRight : Minus;
              return (
                <View key={item.label} style={{ width: '50%' }}>
                  <Txt variant="small">{item.label}</Txt>
                  <Txt style={{ fontSize: 22, fontWeight: '700' }}>{fmt(item.current)} <Txt variant="small">{item.unit}</Txt></Txt>
                  {item.diff != null ? (
                    <Row gap={4}>
                      <Icon size={14} color={t.textSecondary} />
                      <Txt variant="small">{diffFormat.format(item.diff)} {item.unit === '%' ? 'p.p.' : item.unit}</Txt>
                    </Row>
                  ) : <Txt variant="small">Sem comparação anterior</Txt>}
                </View>
              );
            })}
          </View>
        </Section>
      ) : null}

      {records.length > 0 ? (
        <Txt variant="strong" style={{ marginTop: 4 }}>Linha do tempo · {records.length} {records.length === 1 ? 'registro' : 'registros'}</Txt>
      ) : null}
      {records.map((record, idx) => (
        <ProgressRecord
          key={record.id}
          record={record}
          label={`Registro #${records.length - idx}${idx === 0 ? ' · Mais recente' : ''}`}
          onDelete={() => remove(record.id)}
        />
      ))}
    </Screen>
  );
}
