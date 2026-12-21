export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      bandeiras: {
        Row: {
          id: string
          maquininha_id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          maquininha_id: string
          nome: string
        }
        Update: {
          id?: string
          maquininha_id?: string
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "bandeiras_maquininha_id_fkey"
            columns: ["maquininha_id"]
            isOneToOne: false
            referencedRelation: "maquininhas"
            referencedColumns: ["id"]
          },
        ]
      }
      carros: {
        Row: {
          ano: number | null
          ativo: boolean
          cliente_cpf: string | null
          cor: string | null
          marca: string | null
          modelo: string | null
          placa: string
        }
        ComputedFields: never
        Insert: {
          ano?: number | null
          ativo?: boolean
          cliente_cpf?: string | null
          cor?: string | null
          marca?: string | null
          modelo?: string | null
          placa: string
        }
        Update: {
          ano?: number | null
          ativo?: boolean
          cliente_cpf?: string | null
          cor?: string | null
          marca?: string | null
          modelo?: string | null
          placa?: string
        }
        Relationships: [
          {
            foreignKeyName: "carros_cliente_cpf_fkey"
            columns: ["cliente_cpf"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["cpf"]
          },
        ]
      }
      clientes: {
        Row: {
          cpf: string
          created_at: string
          email: string | null
          nome: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          cpf: string
          created_at?: string
          email?: string | null
          nome: string
          whatsapp?: string | null
        }
        Update: {
          cpf?: string
          created_at?: string
          email?: string | null
          nome?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      conciliacao_vinculos: {
        Row: {
          created_at: string
          criado_por: string
          extrato_linha_id: string | null
          grupo: string
          id: string
          motivo: string | null
          ref_id: string
          ref_tipo: string
          regra: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string
          extrato_linha_id?: string | null
          grupo?: string
          id?: string
          motivo?: string | null
          ref_id: string
          ref_tipo: string
          regra: string
          valor?: number
        }
        Update: {
          created_at?: string
          criado_por?: string
          extrato_linha_id?: string | null
          grupo?: string
          id?: string
          motivo?: string | null
          ref_id?: string
          ref_tipo?: string
          regra?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "conciliacao_vinculos_extrato_linha_id_fkey"
            columns: ["extrato_linha_id"]
            isOneToOne: false
            referencedRelation: "extrato_linhas"
            referencedColumns: ["id"]
          },
        ]
      }
      config_integracoes: {
        Row: {
          chave: string
          updated_at: string
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          updated_at?: string
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          updated_at?: string
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      configuracoes_app: {
        Row: {
          chave: string
          updated_at: string
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          updated_at?: string
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          updated_at?: string
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      estoque_pneus: {
        Row: {
          aro: string
          created_at: string
          id: string
          marca: string
          marca_id: string | null
          medida_01: string
          medida_02: string
          quantidade: number
          tipo: string
          valor_medio_compra: number
          valor_venda: number
        }
        ComputedFields: never
        Insert: {
          aro: string
          created_at?: string
          id?: string
          marca: string
          marca_id?: string | null
          medida_01: string
          medida_02: string
          quantidade?: number
          tipo?: string
          valor_medio_compra?: number
          valor_venda?: number
        }
        Update: {
          aro?: string
          created_at?: string
          id?: string
          marca?: string
          marca_id?: string | null
          medida_01?: string
          medida_02?: string
          quantidade?: number
          tipo?: string
          valor_medio_compra?: number
          valor_venda?: number
        }
        Relationships: [
          {
            foreignKeyName: "estoque_pneus_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "marcas_pneus"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_pneus_compras: {
        Row: {
          created_at: string
          data_compra: string
          fornecedor_id: string | null
          id: string
          pneu_id: string
          quantidade: number
          valor_unitario: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_compra?: string
          fornecedor_id?: string | null
          id?: string
          pneu_id: string
          quantidade: number
          valor_unitario?: number
        }
        Update: {
          created_at?: string
          data_compra?: string
          fornecedor_id?: string | null
          id?: string
          pneu_id?: string
          quantidade?: number
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "estoque_pneus_compras_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_pneus_compras_pneu_id_fkey"
            columns: ["pneu_id"]
            isOneToOne: false
            referencedRelation: "estoque_pneus"
            referencedColumns: ["id"]
          },
        ]
      }
      extrato_linhas: {
        Row: {
          arquivo_id: string | null
          chave_unica: string
          contraparte: string | null
          created_at: string
          data: string
          descricao: string
          fornecedor_id: string | null
          hora: string | null
          id: string
          motivo_ignorado: string | null
          movimento: string
          ordem: number
          origem: string
          pendencia_info: Json | null
          raw: Json | null
          regra_aplicada: string | null
          regra_quase: string | null
          saldo: number | null
          status: string
          tarifa: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          arquivo_id?: string | null
          chave_unica: string
          contraparte?: string | null
          created_at?: string
          data: string
          descricao?: string
          fornecedor_id?: string | null
          hora?: string | null
          id?: string
          motivo_ignorado?: string | null
          movimento?: string
          ordem?: number
          origem: string
          pendencia_info?: Json | null
          raw?: Json | null
          regra_aplicada?: string | null
          regra_quase?: string | null
          saldo?: number | null
          status?: string
          tarifa?: number
          valor: number
        }
        Update: {
          arquivo_id?: string | null
          chave_unica?: string
          contraparte?: string | null
          created_at?: string
          data?: string
          descricao?: string
          fornecedor_id?: string | null
          hora?: string | null
          id?: string
          motivo_ignorado?: string | null
          movimento?: string
          ordem?: number
          origem?: string
          pendencia_info?: Json | null
          raw?: Json | null
          regra_aplicada?: string | null
          regra_quase?: string | null
          saldo?: number | null
          status?: string
          tarifa?: number
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "extrato_linhas_arquivo_id_fkey"
            columns: ["arquivo_id"]
            isOneToOne: false
            referencedRelation: "extratos_arquivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extrato_linhas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      extratos_arquivos: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          linhas_novas: number
          linhas_total: number
          nome_original: string
          origem: string
          periodo_fim: string
          periodo_inicio: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          linhas_novas?: number
          linhas_total?: number
          nome_original: string
          origem: string
          periodo_fim: string
          periodo_inicio: string
          storage_path: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          linhas_novas?: number
          linhas_total?: number
          nome_original?: string
          origem?: string
          periodo_fim?: string
          periodo_inicio?: string
          storage_path?: string
        }
        Relationships: []
      }
      fechamentos_dia: {
        Row: {
          contagem_dinheiro: number | null
          contagem_em: string | null
          created_at: string
          data: string
          diferenca_dinheiro: number | null
          fechado_em: string | null
          fechado_por: string | null
          motivo_reabertura: string | null
          observacoes: string | null
          pendencias_qtd: number
          reaberto_em: string | null
          saldo_dinheiro_sistema: number | null
          saldo_inter_extrato: number | null
          saldo_stone_extrato: number | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contagem_dinheiro?: number | null
          contagem_em?: string | null
          created_at?: string
          data: string
          diferenca_dinheiro?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          motivo_reabertura?: string | null
          observacoes?: string | null
          pendencias_qtd?: number
          reaberto_em?: string | null
          saldo_dinheiro_sistema?: number | null
          saldo_inter_extrato?: number | null
          saldo_stone_extrato?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          contagem_dinheiro?: number | null
          contagem_em?: string | null
          created_at?: string
          data?: string
          diferenca_dinheiro?: number | null
          fechado_em?: string | null
          fechado_por?: string | null
          motivo_reabertura?: string | null
          observacoes?: string | null
          pendencias_qtd?: number
          reaberto_em?: string | null
          saldo_dinheiro_sistema?: number | null
          saldo_inter_extrato?: number | null
          saldo_stone_extrato?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      feriados: {
        Row: {
          data: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          data: string
          nome: string
        }
        Update: {
          data?: string
          nome?: string
        }
        Relationships: []
      }
      financeiro_caixa: {
        Row: {
          created_at: string
          id: string
          mes_referencia: string
          saldo_conta_pj: number
          saldo_dinheiro: number
          saldo_stone: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mes_referencia: string
          saldo_conta_pj?: number
          saldo_dinheiro?: number
          saldo_stone?: number
        }
        Update: {
          created_at?: string
          id?: string
          mes_referencia?: string
          saldo_conta_pj?: number
          saldo_dinheiro?: number
          saldo_stone?: number
        }
        Relationships: []
      }
      financeiro_caixa_movimentos: {
        Row: {
          created_at: string
          data: string
          descricao: string
          id: string
          mes_referencia: string
          origem: string
          servico_id: string | null
          servico_pagamento_id: string | null
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: string
          descricao?: string
          id?: string
          mes_referencia: string
          origem?: string
          servico_id?: string | null
          servico_pagamento_id?: string | null
          tipo: string
          valor?: number
        }
        Update: {
          created_at?: string
          data?: string
          descricao?: string
          id?: string
          mes_referencia?: string
          origem?: string
          servico_id?: string | null
          servico_pagamento_id?: string | null
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_caixa_movimentos_servico_pagamento_id_fkey"
            columns: ["servico_pagamento_id"]
            isOneToOne: true
            referencedRelation: "servicos_pagamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_categorias: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          is_system: boolean
          nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          nome: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          nome?: string
        }
        Relationships: []
      }
      financeiro_lancamentos: {
        Row: {
          categoria_id: string | null
          created_at: string
          data: string
          descricao: string
          fornecedor_id: string | null
          id: string
          is_auto: boolean
          mes_referencia: string
          observacoes: string | null
          origem_id: string | null
          parcela_atual: number | null
          parcela_grupo_id: string | null
          parcela_total: number | null
          recorrencia_id: string | null
          status_pagamento: string | null
          tipo: string
          valor_previsto: number
          valor_realizado: number
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          created_at?: string
          data: string
          descricao: string
          fornecedor_id?: string | null
          id?: string
          is_auto?: boolean
          mes_referencia: string
          observacoes?: string | null
          origem_id?: string | null
          parcela_atual?: number | null
          parcela_grupo_id?: string | null
          parcela_total?: number | null
          recorrencia_id?: string | null
          status_pagamento?: string | null
          tipo: string
          valor_previsto?: number
          valor_realizado?: number
        }
        Update: {
          categoria_id?: string | null
          created_at?: string
          data?: string
          descricao?: string
          fornecedor_id?: string | null
          id?: string
          is_auto?: boolean
          mes_referencia?: string
          observacoes?: string | null
          origem_id?: string | null
          parcela_atual?: number | null
          parcela_grupo_id?: string | null
          parcela_total?: number | null
          recorrencia_id?: string | null
          status_pagamento?: string | null
          tipo?: string
          valor_previsto?: number
          valor_realizado?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_lancamentos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "financeiro_categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_lancamentos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_lancamentos_origem_id_fkey"
            columns: ["origem_id"]
            isOneToOne: false
            referencedRelation: "financeiro_origens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_lancamentos_recorrencia_id_fkey"
            columns: ["recorrencia_id"]
            isOneToOne: false
            referencedRelation: "financeiro_recorrencias"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_origens: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          is_system: boolean
          nome: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          nome: string
          tipo: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          nome?: string
          tipo?: string
        }
        Relationships: []
      }
      financeiro_recorrencias: {
        Row: {
          created_at: string
          data_fim: string
          data_inicio: string
          fornecedor_id: string | null
          frequencia: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_fim: string
          data_inicio: string
          fornecedor_id?: string | null
          frequencia: string
          id?: string
        }
        Update: {
          created_at?: string
          data_fim?: string
          data_inicio?: string
          fornecedor_id?: string | null
          frequencia?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_recorrencias_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedor_apelidos: {
        Row: {
          apelido: string
          apelido_normalizado: string
          created_at: string
          fornecedor_id: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apelido: string
          apelido_normalizado: string
          created_at?: string
          fornecedor_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          apelido?: string
          apelido_normalizado?: string
          created_at?: string
          fornecedor_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedor_apelidos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          ativo: boolean
          categoria_padrao_id: string | null
          created_at: string
          endereco: string | null
          id: string
          identificacao_extrato: string | null
          itens_fornecidos: string | null
          nome: string
          origem_padrao_id: string | null
          telefone: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria_padrao_id?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          identificacao_extrato?: string | null
          itens_fornecidos?: string | null
          nome: string
          origem_padrao_id?: string | null
          telefone?: string | null
          tipo?: string
        }
        Update: {
          ativo?: boolean
          categoria_padrao_id?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          identificacao_extrato?: string | null
          itens_fornecidos?: string | null
          nome?: string
          origem_padrao_id?: string | null
          telefone?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_categoria_padrao_id_fkey"
            columns: ["categoria_padrao_id"]
            isOneToOne: false
            referencedRelation: "financeiro_categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_origem_padrao_id_fkey"
            columns: ["origem_padrao_id"]
            isOneToOne: false
            referencedRelation: "financeiro_origens"
            referencedColumns: ["id"]
          },
        ]
      }
      integracao_execucoes: {
        Row: {
          acao: string
          created_at: string
          detalhes: Json | null
          fim: string | null
          id: string
          inicio: string
          integracao: string
          linhas_existentes: number
          linhas_novas: number
          mensagem_erro: string | null
          message_id: string | null
          periodo_fim: string | null
          periodo_inicio: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          created_at?: string
          detalhes?: Json | null
          fim?: string | null
          id?: string
          inicio?: string
          integracao: string
          linhas_existentes?: number
          linhas_novas?: number
          mensagem_erro?: string | null
          message_id?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          status?: string
        }
        Update: {
          acao?: string
          created_at?: string
          detalhes?: Json | null
          fim?: string | null
          id?: string
          inicio?: string
          integracao?: string
          linhas_existentes?: number
          linhas_novas?: number
          mensagem_erro?: string | null
          message_id?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          status?: string
        }
        Relationships: []
      }
      maquininhas: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          nome: string
          taxa_pix_maquina: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome: string
          taxa_pix_maquina?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          nome?: string
          taxa_pix_maquina?: number
        }
        Relationships: []
      }
      marcas_carros: {
        Row: {
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          nome: string
        }
        Update: {
          id?: string
          nome?: string
        }
        Relationships: []
      }
      marcas_pneus: {
        Row: {
          created_at: string
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      modelos_carros: {
        Row: {
          id: string
          marca_id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          marca_id: string
          nome: string
        }
        Update: {
          id?: string
          marca_id?: string
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "modelos_carros_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "marcas_carros"
            referencedColumns: ["id"]
          },
        ]
      }
      servicos: {
        Row: {
          carro_marca: string | null
          carro_marca_livre: string | null
          carro_modelo: string | null
          carro_modelo_livre: string | null
          carro_placa: string | null
          carro_placa_livre: string | null
          cliente_cpf: string | null
          created_at: string
          custo_total: number
          data_encerramento: string | null
          data_entrada: string
          data_orcamento: string | null
          id: string
          is_servico_rapido: boolean
          lucro_liquido: number
          observacoes: string | null
          status: string
          status_pagamento: string
          valor_liquido: number
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          carro_marca?: string | null
          carro_marca_livre?: string | null
          carro_modelo?: string | null
          carro_modelo_livre?: string | null
          carro_placa?: string | null
          carro_placa_livre?: string | null
          cliente_cpf?: string | null
          created_at?: string
          custo_total?: number
          data_encerramento?: string | null
          data_entrada?: string
          data_orcamento?: string | null
          id: string
          is_servico_rapido?: boolean
          lucro_liquido?: number
          observacoes?: string | null
          status?: string
          status_pagamento?: string
          valor_liquido?: number
          valor_total?: number
        }
        Update: {
          carro_marca?: string | null
          carro_marca_livre?: string | null
          carro_modelo?: string | null
          carro_modelo_livre?: string | null
          carro_placa?: string | null
          carro_placa_livre?: string | null
          cliente_cpf?: string | null
          created_at?: string
          custo_total?: number
          data_encerramento?: string | null
          data_entrada?: string
          data_orcamento?: string | null
          id?: string
          is_servico_rapido?: boolean
          lucro_liquido?: number
          observacoes?: string | null
          status?: string
          status_pagamento?: string
          valor_liquido?: number
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicos_carro_placa_fkey"
            columns: ["carro_placa"]
            isOneToOne: false
            referencedRelation: "carros"
            referencedColumns: ["placa"]
          },
          {
            foreignKeyName: "servicos_cliente_cpf_fkey"
            columns: ["cliente_cpf"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["cpf"]
          },
        ]
      }
      servicos_custos: {
        Row: {
          data_compra: string | null
          forma_pagamento: string
          fornecedor_id: string | null
          id: string
          item: string
          quantidade: number
          servico_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          data_compra?: string | null
          forma_pagamento?: string
          fornecedor_id?: string | null
          id?: string
          item: string
          quantidade?: number
          servico_id: string
          valor?: number
        }
        Update: {
          data_compra?: string | null
          forma_pagamento?: string
          fornecedor_id?: string | null
          id?: string
          item?: string
          quantidade?: number
          servico_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicos_custos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_custos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      servicos_historico: {
        Row: {
          alterado_em: string
          campo: string
          id: string
          servico_id: string
          valor_anterior: string | null
          valor_novo: string | null
        }
        ComputedFields: never
        Insert: {
          alterado_em?: string
          campo: string
          id?: string
          servico_id: string
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Update: {
          alterado_em?: string
          campo?: string
          id?: string
          servico_id?: string
          valor_anterior?: string | null
          valor_novo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "servicos_historico_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      servicos_itens: {
        Row: {
          descricao: string
          id: string
          ordem: number
          servico_id: string
        }
        ComputedFields: never
        Insert: {
          descricao: string
          id?: string
          ordem?: number
          servico_id: string
        }
        Update: {
          descricao?: string
          id?: string
          ordem?: number
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "servicos_itens_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      servicos_pagamentos: {
        Row: {
          bandeira_id: string | null
          data_pagamento: string | null
          id: string
          maquininha_id: string | null
          pago: boolean
          parcelas: number | null
          servico_id: string
          taxa_aplicada: number
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          bandeira_id?: string | null
          data_pagamento?: string | null
          id?: string
          maquininha_id?: string | null
          pago?: boolean
          parcelas?: number | null
          servico_id: string
          taxa_aplicada?: number
          tipo: string
          valor?: number
        }
        Update: {
          bandeira_id?: string | null
          data_pagamento?: string | null
          id?: string
          maquininha_id?: string | null
          pago?: boolean
          parcelas?: number | null
          servico_id?: string
          taxa_aplicada?: number
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicos_pagamentos_bandeira_id_fkey"
            columns: ["bandeira_id"]
            isOneToOne: false
            referencedRelation: "bandeiras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_pagamentos_maquininha_id_fkey"
            columns: ["maquininha_id"]
            isOneToOne: false
            referencedRelation: "maquininhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_pagamentos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      servicos_pneus: {
        Row: {
          aro: string | null
          baixa_estoque: boolean
          id: string
          marca: string | null
          medida_01: string | null
          medida_02: string | null
          pneu_id: string | null
          quantidade: number
          servico_id: string
          tipo: string | null
          valor_unitario: number
        }
        ComputedFields: never
        Insert: {
          aro?: string | null
          baixa_estoque?: boolean
          id?: string
          marca?: string | null
          medida_01?: string | null
          medida_02?: string | null
          pneu_id?: string | null
          quantidade?: number
          servico_id: string
          tipo?: string | null
          valor_unitario?: number
        }
        Update: {
          aro?: string | null
          baixa_estoque?: boolean
          id?: string
          marca?: string | null
          medida_01?: string | null
          medida_02?: string | null
          pneu_id?: string | null
          quantidade?: number
          servico_id?: string
          tipo?: string | null
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "servicos_pneus_pneu_id_fkey"
            columns: ["pneu_id"]
            isOneToOne: false
            referencedRelation: "estoque_pneus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_pneus_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      taxas: {
        Row: {
          bandeira_id: string
          id: string
          parcelas_ate: number | null
          parcelas_de: number | null
          percentual: number
          tipo_pagamento: string
        }
        ComputedFields: never
        Insert: {
          bandeira_id: string
          id?: string
          parcelas_ate?: number | null
          parcelas_de?: number | null
          percentual?: number
          tipo_pagamento: string
        }
        Update: {
          bandeira_id?: string
          id?: string
          parcelas_ate?: number | null
          parcelas_de?: number | null
          percentual?: number
          tipo_pagamento?: string
        }
        Relationships: [
          {
            foreignKeyName: "taxas_bandeira_id_fkey"
            columns: ["bandeira_id"]
            isOneToOne: false
            referencedRelation: "bandeiras"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      vw_conciliacao_pendencias: {
        Row: {
          data: string | null
          descricao: string | null
          fornecedor_sugerido: string | null
          fornecedor_sugerido_id: string | null
          lado: string | null
          origem: string | null
          pendencia_info: Json | null
          ref_id: string | null
          ref_tipo: string | null
          regra_quase: string | null
          tipo_pendencia: string | null
          valor: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_fechamento_movimento_dia: {
        Row: {
          data: string | null
          tem_caixa: boolean | null
          tem_extrato: boolean | null
          tem_inter: boolean | null
          tem_lancamento: boolean | null
          tem_pagamento: boolean | null
          tem_pagamento_stone: boolean | null
          tem_stone_vendas: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_fechamento_resumo_dia: {
        Row: {
          cartoes_esperado: number | null
          cartoes_recebido: number | null
          contagem_dinheiro: number | null
          data: string | null
          depositos_caixa: number | null
          diferenca_dinheiro: number | null
          dinheiro_os: number | null
          entradas_inter: number | null
          fechado_em: string | null
          ignoradas_qtd: number | null
          motivo_reabertura: string | null
          observacoes: string | null
          pendencias_qtd: number | null
          pix_stone: number | null
          reaberto_em: string | null
          saidas_inter: number | null
          saldo_dinheiro_sistema: number | null
          saldo_inter_extrato: number | null
          saldo_stone_extrato: number | null
          saques_caixa: number | null
          status: string | null
          taxa_divergente_qtd: number | null
          vendas_stone_bruto: number | null
          vendas_stone_liquido: number | null
          vendas_stone_qtd: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      aplicar_conciliacao: {
        Args: {
          p_data_fim: string
          p_data_inicio: string
          p_linhas: Json
          p_vinculos: Json
        }
        Returns: undefined
      }
      buscar_servicos: { Args: { p_termo: string }; Returns: string[] }
      desfazer_conciliacao_refs: {
        Args: { p_ids: string[]; p_ref_tipo: string }
        Returns: string[]
      }
      excluir_servico: { Args: { p_id: string }; Returns: string[] }
      generate_service_id: { Args: Record<PropertyKey, never>; Returns: string }
      ignorar_linha_extrato: {
        Args: { p_id: string; p_motivo: string }
        Returns: undefined
      }
      importar_extrato_linhas: {
        Args: { p_arquivo_id: string; p_linhas: Json }
        Returns: {
          atualizadas: number
          existentes: number
          novas: number
        }[]
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      listar_extratos: {
        Args: {
          p_busca?: string
          p_fim: string
          p_inicio: string
          p_origem: string
          p_pagina?: number
          p_status?: string
        }
        Returns: Json
      }
      marcar_parcela_paga: {
        Args: { p_lancamento_id: string; p_linha_id: string }
        Returns: undefined
      }
      normalizar_texto: { Args: { "": string }; Returns: string }
      proximo_dia_util: { Args: { p_data: string }; Returns: string }
      relatorio_custos_resumo: {
        Args: {
          p_data_from?: string
          p_data_to?: string
          p_fornecedor_id?: string
          p_item?: string
          p_sem_fornecedor?: boolean
          p_servico_id?: string
        }
        Returns: {
          total_itens: number
          total_quantidade: number
          total_servicos: number
          total_valor: number
        }[]
      }
      relatorio_pagamentos_resumo: {
        Args: {
          p_bandeira_id?: string
          p_data_from?: string
          p_data_to?: string
          p_maquininha_id?: string
          p_sem_maquininha?: boolean
          p_servico_id?: string
          p_status?: string
          p_tipo?: string
        }
        Returns: {
          total_itens: number
          total_pago: number
          total_pendente: number
          total_servicos: number
          total_taxas: number
        }[]
      }
      reverter_extrato: {
        Args: { p_acao: string; p_id: string }
        Returns: string[]
      }
      salvar_fornecedor_com_apelidos: {
        Args: { p_apelidos: string[]; p_dados: Json; p_id: string }
        Returns: string
      }
      stone_vendas_corte: { Args: Record<PropertyKey, never>; Returns: string }
      valor_busca: { Args: { p: string }; Returns: number }
      verificar_cron_token: { Args: { p_token: string }; Returns: boolean }
      vincular_saidas: {
        Args: { p_acao?: string; p_linhas: string[]; p_refs: Json }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "staff"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "staff"],
    },
  },
} as const
