(() => {
  "use strict";

  const DB_KEY = "laboratorioChacaraDB";
  const BACKUP_KEY = "laboratorioChacaraLastBackupAt";
  const THEME_KEY = "laboratorioChacaraTheme";
  const PROFILE_KEY = "laboratorioChacaraActiveProfile";
  const USERS = ["Valmir", "Amanda"];
  const ZONES = ["Casa", "Curva de Nível 1", "Curva de Nível 2", "Curva de Nível 3", "Curva de Nível 4", "Galinheiro", "Pomar", "Poço / Irrigação", "Área Geral"];
  const CATEGORIES = ["Salário/Renda", "Alimentação/Mercado", "Insumos/Solo", "Construção", "Criação", "Venda de Produção", "Outros"];
  const COLLECTIONS = ["movimentacoes", "precosMercado", "plantios", "colheitas", "criacoes", "producaoAnimal", "construcoes", "atividadesFisicas", "fechamentosMensais"];
  const ROUTES = ["inicio", "construcoes", "plantios", "criacao", "financeiro", "precos", "planejamento", "saude"];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const today = () => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  };
  const monthNow = () => today().slice(0, 7);
  const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const money = (value) => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const formatDate = (value) => {
    if (!value) return "Sem data";
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR");
  };
  const dateIsRecent = (value, days) => {
    const date = new Date(`${String(value || "").slice(0, 10)}T00:00:00`);
    return !Number.isNaN(date.getTime()) && date >= new Date(new Date().setHours(0, 0, 0, 0) - days * 86400000);
  };
  const defaults = () => ({
    movimentacoes: [],
    precosMercado: [],
    plantios: [],
    colheitas: [],
    criacoes: [],
    producaoAnimal: [],
    construcoes: [],
    atividadesFisicas: [],
    fechamentosMensais: [],
    configuracoes: {
      metaHorasSemanais: 6,
      metaAerobicaSemanal: 150,
      metaFortalecimentoSemanal: 2,
      atividadesPlanejadas: [],
      zonasChacara: ZONES.slice()
    }
  });

  function makePriceExamples() {
    const examples = [
      ["Ovos caipira/vermelho", "dúzia"],
      ["Mandioca", "kg"],
      ["Batata-doce", "kg"],
      ["Milho verde", "espiga"],
      ["Feijão carioca", "kg"],
      ["Banana", "kg"]
    ];
    return examples.map(([produto, unidade]) => ({
      id: `exemplo-preco-${produto.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      produto, preco: null, unidade, estabelecimento: "", dataConsulta: "",
      observacoes: "Exemplo editável: preencha o preço da sua região.",
      updatedAt: new Date().toISOString(), exemplo: true
    }));
  }

  let db;
  let activeUser = "";
  let selectedWorkScope = "individual";
  const userFilters = { movements: "todos", prices: "todos", plantings: "todos", harvests: "todos", animals: "todos", animalProduction: "todos", constructions: "todos", activities: "todos", closings: "todos" };
  let activeRoute = "inicio";
  let editingMovementId = null;
  let editingPriceId = null;
  let editingPlantId = null;
  let editingHarvestId = null;
  let editingCreationId = null;
  let editingAnimalProductionId = null;
  let editingActivityId = null;
  let editingConstructionId = null;
  let editingPlanId = null;
  let selectedAnimalMonth = monthNow();
  let selectedHealthMonth = monthNow();
  let selectedPlanningYear = new Date().getFullYear();
  let selectedPlanningScenario = "esperado";
  let selectedClosingMonth = monthNow();
  let economyView = "precos";
  let selectedQuickType = "movimentacao";
  let toastTimer;

  function creatorOf(record) {
    return USERS.includes(record?.criadoPor) ? record.criadoPor : "Valmir";
  }

  function auditRecord(record, existing = null, selectedCreator = "") {
    const creator = USERS.includes(selectedCreator)
      ? selectedCreator
      : existing ? creatorOf(existing) : activeUser;
    return {
      ...record,
      criadoPor: USERS.includes(creator) ? creator : "Valmir",
      ...(existing ? { atualizadoPor: activeUser } : { atualizadoPor: undefined }),
      updatedAt: new Date().toISOString()
    };
  }

  function creatorField(item = {}) {
    if (!item.id) return "";
    const owner = creatorOf(item);
    const editNote = USERS.includes(item.atualizadoPor) ? ` · última edição por ${escapeHTML(item.atualizadoPor)}` : "";
    return `<div class="field"><label>Responsável original${editNote}</label><select name="criadoPor" aria-label="Responsável original"><option value="Valmir" ${owner === "Valmir" ? "selected" : ""}>Valmir</option><option value="Amanda" ${owner === "Amanda" ? "selected" : ""}>Amanda</option></select></div>`;
  }

  function creatorBadge(item) {
    const editor = USERS.includes(item?.atualizadoPor) ? ` · última edição por ${item.atualizadoPor}` : "";
    const editLabel = USERS.includes(item?.atualizadoPor) ? `<small class="audit-editor">editado por ${escapeHTML(item.atualizadoPor)}</small>` : "";
    return `<span class="record-audit"><span class="badge creator-badge" title="Criado por ${escapeHTML(creatorOf(item))}${escapeHTML(editor)}">${escapeHTML(creatorOf(item))}</span>${editLabel}</span>`;
  }

  const PAYMENT_METHODS = ["Dinheiro / Pix", "Cartão de Débito", "Cartão de Crédito", "Boleto / Outros"];

  function paymentBadge(item) {
    if (item.tipo !== "saida") return "";
    const method = PAYMENT_METHODS.includes(item.formaPagamento) ? item.formaPagamento : "Não informado";
    const condition = item.totalParcelas > 1
      ? `${item.parcelaAtual || 1}/${item.totalParcelas}`
      : item.condicaoPagamento || "À vista";
    return `<span class="badge payment-badge">${escapeHTML(method)} · ${escapeHTML(condition)}</span>`;
  }

  function paymentFields(prefix, item = {}, editing = false) {
    const hasRecordedMethod = PAYMENT_METHODS.includes(item.formaPagamento);
    const method = hasRecordedMethod ? item.formaPagamento : editing ? "" : "Dinheiro / Pix";
    const condition = item.totalParcelas > 1 || item.condicaoPagamento === "Parcelado" ? "Parcelado" : "À vista";
    return `<div class="field full payment-fields" id="${prefix}-payment-fields">
      <div class="payment-grid">
        <div class="field"><label for="${prefix}-payment-method">Forma de pagamento</label><select id="${prefix}-payment-method" name="formaPagamento">${editing && !hasRecordedMethod ? '<option value="" selected>Não informado</option>' : ""}${PAYMENT_METHODS.map((option) => `<option value="${escapeHTML(option)}" ${method === option ? "selected" : ""}>${escapeHTML(option)}</option>`).join("")}</select></div>
        <div class="field"><label for="${prefix}-payment-condition">Condição de pagamento</label><select id="${prefix}-payment-condition" name="condicaoPagamento" ${editing ? "disabled" : ""}><option value="À vista" ${condition === "À vista" ? "selected" : ""}>À vista</option><option value="Parcelado" ${condition === "Parcelado" ? "selected" : ""}>Parcelado</option></select></div>
        <div class="field payment-installments" id="${prefix}-installments-field" ${condition !== "Parcelado" ? "hidden" : ""}><label for="${prefix}-installments">Número de parcelas</label><input id="${prefix}-installments" name="totalParcelas" type="number" min="2" max="48" step="1" value="${item.totalParcelas > 1 ? item.totalParcelas : 2}" ${editing ? "disabled" : ""} ${condition === "Parcelado" && !editing ? "required" : ""}></div>
      </div>
      ${editing ? '<p class="form-note">O parcelamento é definido ao criar a saída; para manter o histórico, cada parcela existente é editada individualmente.</p>' : ""}
    </div>`;
  }

  function bindPaymentFields(typeId, prefix) {
    const type = $(`#${typeId}`);
    const condition = $(`#${prefix}-payment-condition`);
    const installments = $(`#${prefix}-installments`);
    const container = $(`#${prefix}-payment-fields`);
    const installmentsField = $(`#${prefix}-installments-field`);
    const editableInstallments = !installments.disabled;
    const update = () => {
      container.hidden = type.value !== "saida";
      const isInstallment = type.value === "saida" && condition.value === "Parcelado";
      installmentsField.hidden = !isInstallment;
      installments.required = isInstallment && editableInstallments;
      installments.disabled = !isInstallment || !editableInstallments;
    };
    type.addEventListener("change", update);
    condition.addEventListener("change", update);
    update();
  }

  function incrementMonth(dateString, offset) {
    const [year, month, day] = dateString.split("-").map(Number);
    const firstOfTarget = new Date(year, month - 1 + offset, 1);
    const lastDay = new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth() + 1, 0).getDate();
    const targetDay = Math.min(day, lastDay);
    return `${firstOfTarget.getFullYear()}-${String(firstOfTarget.getMonth() + 1).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
  }

  function movementRecords(record, existing = null) {
    if (existing) return [auditRecord(record, existing, record.criadoPor)];
    if (record.tipo !== "saida") return [auditRecord(record)];

    const isInstallment = record.condicaoPagamento === "Parcelado";
    const total = isInstallment ? Number(record.totalParcelas) : 1;
    if (isInstallment && (!Number.isInteger(total) || total < 2 || total > 48)) {
      throw new Error("O número de parcelas deve estar entre 2 e 48.");
    }
    if (total === 1) {
      return [auditRecord({
        ...record,
        condicaoPagamento: "À vista",
        parcelaAtual: 1,
        totalParcelas: 1
      })];
    }

    const totalCents = Math.round(Number(record.valor) * 100);
    const centsPerInstallment = Math.floor(totalCents / total);
    const firstInstallmentCents = centsPerInstallment + (totalCents - centsPerInstallment * total);
    const groupId = uid();
    return Array.from({ length: total }, (_, index) => {
      const installmentNumber = index + 1;
      const cents = installmentNumber === 1 ? firstInstallmentCents : centsPerInstallment;
      const installment = {
        ...record,
        id: uid(),
        data: incrementMonth(record.data, index),
        valor: cents / 100,
        descricao: `${record.descricao || record.categoria} (Parcela ${installmentNumber}/${total})`,
        situacao: installmentNumber === 1 ? record.situacao : "prevista",
        condicaoPagamento: "Parcelado",
        parcelaAtual: installmentNumber,
        totalParcelas: total,
        grupoParcelaId: groupId
      };
      return auditRecord(installment);
    });
  }

  function creatorFilterMarkup(key, label = "Usuário") {
    const selected = userFilters[key] || "todos";
    return `<div class="field"><label for="filter-user-${escapeHTML(key)}">${label}</label><select id="filter-user-${escapeHTML(key)}" data-creator-filter="${escapeHTML(key)}"><option value="todos" ${selected === "todos" ? "selected" : ""}>Todos</option><option value="Valmir" ${selected === "Valmir" ? "selected" : ""}>Valmir</option><option value="Amanda" ${selected === "Amanda" ? "selected" : ""}>Amanda</option></select></div>`;
  }

  function filterByCreator(rows, key) {
    const selected = userFilters[key] || "todos";
    return selected === "todos" ? rows : rows.filter((item) => creatorOf(item) === selected);
  }

  function bindCreatorFilters() {
    $$("[data-creator-filter]").forEach((select) => select.addEventListener("change", (event) => {
      userFilters[event.currentTarget.dataset.creatorFilter] = event.currentTarget.value;
      render();
    }));
  }

  function trackedHealthRows(rows) {
    return rows.filter((item) => creatorOf(item) === activeUser);
  }

  function workMinutesForCurrentScope(rows) {
    const workRows = rows.filter(isWork);
    const scoped = selectedWorkScope === "couple" ? workRows : workRows.filter((item) => creatorOf(item) === activeUser);
    return scoped.reduce((sum, item) => sum + activityMinutes(item), 0);
  }

  function workScopeControl(id = "work-scope") {
    return `<label class="month-control work-scope-control" for="${id}">Horas da chácara <select id="${id}"><option value="individual" ${selectedWorkScope === "individual" ? "selected" : ""}>${escapeHTML(activeUser || "Valmir")} · individual</option><option value="couple" ${selectedWorkScope === "couple" ? "selected" : ""}>Casal · total</option></select></label>`;
  }

  function bindWorkScope(id, rerender) {
    const select = $(`#${id}`);
    if (select) select.addEventListener("change", (event) => {
      selectedWorkScope = event.target.value;
      rerender();
    });
  }

  function loadDB() {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) {
      const fresh = defaults();
      fresh.precosMercado = makePriceExamples();
      fresh.updatedAt = new Date().toISOString();
      localStorage.setItem(DB_KEY, JSON.stringify(fresh));
      localStorage.setItem(BACKUP_KEY, fresh.updatedAt);
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const base = defaults();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("O conteúdo salvo não tem um formato de dados válido.");
    }
    COLLECTIONS.forEach((key) => { base[key] = Array.isArray(parsed[key]) ? parsed[key] : []; });
    base.configuracoes = {
      ...base.configuracoes,
      ...(parsed.configuracoes && typeof parsed.configuracoes === "object" ? parsed.configuracoes : {})
    };
    if (!Array.isArray(base.configuracoes.zonasChacara)) base.configuracoes.zonasChacara = ZONES.slice();
    if (!Array.isArray(base.configuracoes.atividadesPlanejadas)) base.configuracoes.atividadesPlanejadas = [];
    base.updatedAt = parsed.updatedAt || "";
    return base;
  }

  function saveDB() {
    db.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch (error) {
      showToast(`Não foi possível salvar neste dispositivo: ${error.message}`, true);
      throw error;
    }
    updateBackupWarning();
  }

  function updateBackupWarning() {
    const warning = $("#backup-warning");
    const lastBackup = localStorage.getItem(BACKUP_KEY) || "";
    const changed = Boolean(db.updatedAt && (!lastBackup || new Date(db.updatedAt) > new Date(lastBackup)));
    warning.hidden = !changed;
    document.body.classList.toggle("has-backup-warning", changed);
  }

  function showToast(message, isError = false) {
    const region = $("#toast-region");
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    region.appendChild(toast);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.remove(), 4200);
  }

  function exportJSON(recentOnly = false) {
    const exportedAt = new Date().toISOString();
    const data = {};
    COLLECTIONS.forEach((key) => {
      data[key] = recentOnly
        ? db[key].filter((item) => dateIsRecent(item.data || item.dataConsulta || item.createdAt || item.updatedAt, 30))
        : db[key];
    });
    data.configuracoes = db.configuracoes;
    data.updatedAt = db.updatedAt;
    const payload = {
      app: "Laboratório da Chácara",
      version: 1,
      exportedAt,
      recentOnly,
      data
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const suffix = recentOnly ? "-recentes-30-dias" : "-backup";
    anchor.href = url;
    anchor.download = `laboratorio-chacara${suffix}-${today()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    if (!recentOnly) {
      localStorage.setItem(BACKUP_KEY, exportedAt);
      updateBackupWarning();
      showToast("Backup completo exportado.");
    } else {
      showToast("Registros dos últimos 30 dias exportados.");
    }
  }

  function getImportData(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("O arquivo não contém um objeto JSON.");
    const data = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : parsed;
    const recognized = COLLECTIONS.filter((key) => Array.isArray(data[key]));
    if (!recognized.length) throw new Error("O JSON não contém coleções reconhecidas para importar.");
    return { data, recognized, exportedAt: parsed.exportedAt || data.updatedAt || "" };
  }

  function mergeImport(parsed) {
    const { data, recognized } = getImportData(parsed);
    let added = 0;
    let replaced = 0;
    recognized.forEach((key) => {
      const current = new Map(db[key].filter((item) => item && item.id != null).map((item) => [String(item.id), item]));
      data[key].forEach((incoming) => {
        if (!incoming || incoming.id == null || String(incoming.id).trim() === "") return;
        const id = String(incoming.id);
        const existing = current.get(id);
        if (!existing) {
          current.set(id, incoming);
          added += 1;
          return;
        }
        const oldTime = Date.parse(existing.updatedAt || existing.createdAt || "") || 0;
        const newTime = Date.parse(incoming.updatedAt || incoming.createdAt || "") || 0;
        if (newTime > oldTime) {
          current.set(id, incoming);
          replaced += 1;
        }
      });
      db[key] = Array.from(current.values());
    });
    if (data.configuracoes && typeof data.configuracoes === "object") {
      const currentPlanned = Array.isArray(db.configuracoes.atividadesPlanejadas) ? db.configuracoes.atividadesPlanejadas : [];
      const incomingPlanned = Array.isArray(data.configuracoes.atividadesPlanejadas) ? data.configuracoes.atividadesPlanejadas : [];
      const plannedById = new Map(currentPlanned.filter((item) => item?.id).map((item) => [String(item.id), item]));
      incomingPlanned.forEach((item) => {
        if (!item?.id) return;
        const existing = plannedById.get(String(item.id));
        const oldTime = Date.parse(existing?.updatedAt || "") || 0;
        const newTime = Date.parse(item.updatedAt || "") || 0;
        if (!existing || newTime > oldTime) plannedById.set(String(item.id), item);
      });
      db.configuracoes = {
        ...db.configuracoes,
        ...data.configuracoes,
        atividadesPlanejadas: Array.from(plannedById.values())
      };
      if (!Array.isArray(db.configuracoes.zonasChacara)) db.configuracoes.zonasChacara = ZONES.slice();
    }
    saveDB();
    render();
    showToast(`Mesclagem concluída: ${added} novo(s) e ${replaced} atualizado(s), sem apagar registros.`);
  }

  function localDate(value) {
    const parts = String(value || "").slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  function weekStart(date = new Date()) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return start;
  }
  function dateInWeek(item) {
    const date = localDate(item.data || item.date);
    if (!date) return false;
    const start = weekStart();
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return date >= start && date < end;
  }
  function activityMinutes(item) { return Number(item.minutosAtivos ?? item.duracaoMinutos ?? item.minutos ?? 0) || 0; }
  function activityKind(item) { return normalize(item.tipo || item.categoria || "atividadeFisica"); }
  function isWork(item) { return activityKind(item).includes("trabalho") || activityKind(item).includes("util"); }
  function isStrength(item) {
    return item.fortalecimento === true || ["1", "true", "sim"].includes(normalize(item.fortalecimento));
  }
  function intensityOf(item) {
    const intensity = normalize(item.intensidade || "moderada");
    if (intensity.includes("vigor")) return "vigorosa";
    if (intensity.includes("leve")) return "leve";
    return "moderada";
  }
  function aerobicEquivalent(item) {
    const factor = intensityOf(item) === "vigorosa" ? 2 : intensityOf(item) === "moderada" ? 1 : 0;
    return activityMinutes(item) * factor;
  }
  function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  }
  function normalizedUnit(value) {
    const unit = normalize(value);
    if (["un", "unid", "unidade", "unidades"].includes(unit)) return "unidade";
    if (["dz", "duzia", "duzias"].includes(unit)) return "duzia";
    if (["kg", "quilo", "quilos"].includes(unit)) return "kg";
    if (["g", "grama", "gramas"].includes(unit)) return "g";
    return unit;
  }
  function convertQuantity(quantity, fromUnit, toUnit) {
    const from = normalizedUnit(fromUnit);
    const to = normalizedUnit(toUnit);
    if (from === to) return Number(quantity) || 0;
    if (from === "unidade" && to === "duzia") return (Number(quantity) || 0) / 12;
    if (from === "duzia" && to === "unidade") return (Number(quantity) || 0) * 12;
    if (from === "g" && to === "kg") return (Number(quantity) || 0) / 1000;
    if (from === "kg" && to === "g") return (Number(quantity) || 0) * 1000;
    return null;
  }
  function findPriceReference(product, unit) {
    const sought = normalize(product);
    if (!sought) return null;
    const candidates = db.precosMercado.filter((item) => {
      if (!Number.isFinite(Number(item.preco)) || Number(item.preco) <= 0) return false;
      if (convertQuantity(1, unit, item.unidade) === null) return false;
      const current = normalize(item.produto);
      if (!current) return false;
      return current === sought || current.includes(sought) || sought.includes(current);
    });
    candidates.sort((a, b) => {
      const aExact = normalize(a.produto) === sought ? 1 : 0;
      const bExact = normalize(b.produto) === sought ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return String(b.dataConsulta || "").localeCompare(String(a.dataConsulta || ""));
    });
    return candidates[0] || null;
  }
  function estimateAtMarketPrice(product, quantity, unit) {
    const reference = findPriceReference(product, unit);
    if (!reference) return { amount: 0, reference: null, stale: false };
    const equivalentQuantity = convertQuantity(quantity, unit, reference.unidade);
    return {
      amount: equivalentQuantity * Number(reference.preco),
      reference,
      stale: Boolean(reference.dataConsulta) && !dateIsRecent(reference.dataConsulta, 60)
    };
  }
  function harvestPlant(record) {
    return db.plantios.find((item) => item.id === record.plantioId) || null;
  }
  function harvestEconomy(record) {
    const plant = harvestPlant(record);
    const product = plant ? `${plant.cultura || ""} ${plant.variedade || ""}`.trim() : record.cultura || record.produto || "";
    return estimateAtMarketPrice(product, Number(record.consumoFamilia || 0), record.unidade);
  }
  function animalEconomy(record) {
    return estimateAtMarketPrice(record.produto, Number(record.consumoFamilia || 0), record.unidade);
  }
  function estimatedFoodSavings(month) {
    const cropSavings = filteredByMonth(db.colheitas, month).reduce((total, item) => total + harvestEconomy(item).amount, 0);
    const animalSavings = filteredByMonth(db.producaoAnimal, month).reduce((total, item) => total + animalEconomy(item).amount, 0);
    return cropSavings + animalSavings;
  }
  function savingsWarnings(month) {
    return [...filteredByMonth(db.colheitas, month).map(harvestEconomy), ...filteredByMonth(db.producaoAnimal, month).map(animalEconomy)]
      .filter((estimate) => estimate.stale).length;
  }
  function healthStats(rows = trackedHealthRows(db.atividadesFisicas.filter(dateInWeek))) {
    const aerobic = rows.reduce((sum, item) => sum + aerobicEquivalent(item), 0);
    const moderateMinutes = rows.filter((item) => intensityOf(item) === "moderada").reduce((sum, item) => sum + activityMinutes(item), 0);
    const vigorousMinutes = rows.filter((item) => intensityOf(item) === "vigorosa").reduce((sum, item) => sum + activityMinutes(item), 0);
    const strengthDays = new Set(rows.filter(isStrength).map((item) => item.data).filter(Boolean));
    return { aerobic, moderateMinutes, vigorousMinutes, strengthDays: strengthDays.size };
  }
  function healthCircleSvg(progress, label = "Progresso aeróbico semanal") {
    const circumference = 2 * Math.PI * 43;
    const fraction = Math.max(0, Math.min(1, progress));
    return `<svg class="health-progress-svg" viewBox="0 0 110 110" role="img" aria-label="${escapeHTML(label)}">
      <circle class="health-progress-track" cx="55" cy="55" r="43"></circle>
      <circle class="health-progress-value" cx="55" cy="55" r="43" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - fraction)}"></circle>
      <text class="health-progress-number" x="55" y="52">${Math.round(fraction * 100)}%</text>
      <text class="health-progress-caption" x="55" y="69">da meta</text>
    </svg>`;
  }
  function linkedPlantActivities(plantId) {
    return db.atividadesFisicas.filter((item) => item.vinculoTipo === "plantio" && item.vinculoId === plantId);
  }
  function plantHarvests(plantId) {
    return db.colheitas.filter((item) => item.plantioId === plantId);
  }
  function plantCosts(plant) {
    const initial = Number(plant.custoInicial || 0);
    const supplies = db.movimentacoes.filter((item) => item.plantioId === plant.id && item.tipo === "saida" && item.categoria === "Insumos/Solo" && item.vinculoTipo !== "plantio-custo-inicial");
    return initial + supplies.reduce((sum, item) => sum + Number(item.valor || 0), 0);
  }
  function monthlyProduction(month) {
    const totals = new Map();
    const add = (name, unit, quantity) => {
      const key = `${normalize(name)}|${normalizedUnit(unit)}`;
      const current = totals.get(key) || { name, unit, quantity: 0 };
      current.quantity += Number(quantity) || 0;
      totals.set(key, current);
    };
    filteredByMonth(db.colheitas, month).forEach((item) => {
      const plant = harvestPlant(item);
      add(plant?.cultura || item.cultura || "Colheita", item.unidade, item.quantidade);
    });
    filteredByMonth(db.producaoAnimal, month).forEach((item) => add(item.produto || "Produção animal", item.unidade, item.quantidade));
    return Array.from(totals.values()).sort((a, b) => b.quantity - a.quantity);
  }
  function filteredByMonth(rows, month) {
    return rows.filter((item) => String(item.data || item.dataConsulta || "").slice(0, 7) === month);
  }
  function monthMetrics(month) {
    const movements = filteredByMonth(db.movimentacoes, month).filter((item) => item.situacao === "realizada");
    const sum = (predicate) => movements.filter(predicate).reduce((total, item) => total + Number(item.valor || 0), 0);
    const income = (item) => item.tipo === "entrada";
    const expense = (item) => item.tipo === "saida";
    const sales = (item) => income(item) && item.categoria === "Venda de Produção";
    return [
      ["Receitas da Família", sum((item) => income(item) && item.origem === "familia")],
      ["Despesas da Família", sum((item) => expense(item) && item.origem === "familia")],
      ["Gastos com Mercado", sum((item) => expense(item) && item.categoria === "Alimentação/Mercado")],
      ["Despesas da Chácara", sum((item) => expense(item) && item.origem === "chacara")],
      ["Receitas de Vendas", sum(sales)],
      ["Saldo Financeiro Real", sum((item) => income(item)) - sum(expense)]
    ];
  }
  function renderDashboard() {
    const month = $("#dashboard-month")?.value || monthNow();
    const metrics = monthMetrics(month);
    const weekActivities = db.atividadesFisicas.filter(dateInWeek);
    const workMinutes = workMinutesForCurrentScope(weekActivities);
    const health = healthStats(trackedHealthRows(weekActivities));
    const weeklyGoal = Number(db.configuracoes.metaHorasSemanais) || 6;
    const aerobicGoal = Number(db.configuracoes.metaAerobicaSemanal) || 150;
    const strengthGoal = Number(db.configuracoes.metaFortalecimentoSemanal) || 2;
    const recent = filterByCreator(db.movimentacoes.filter((item) => item.data && item.data.slice(0, 7) === month), "movements").slice().sort((a, b) => b.data.localeCompare(a.data)).slice(0, 5);
    const activePlantings = db.plantios.filter((item) => normalize(item.status) !== "encerrado");
    const nextPlantings = activePlantings.filter((item) => item.previsaoColheita).slice().sort((a, b) => a.previsaoColheita.localeCompare(b.previsaoColheita)).slice(0, 4);
    const production = monthlyProduction(month);
    const warningCount = savingsWarnings(month);
    const activeConstructions = db.construcoes.filter((item) => item.status === "Em andamento");
    const [planningYear, planningMonth] = month.split("-").map(Number);
    const upcomingPlans = annualMonthEvents(planningYear, planningMonth).events.slice(0, 5);
    const cappedHours = Math.min(workMinutes / 60, weeklyGoal);
    const cappedAerobic = Math.min(health.aerobic, aerobicGoal);
    $("#main-content").innerHTML = `
      <div class="page-heading">
        <div><p class="eyebrow">VISÃO GERAL</p><h1>Bom trabalho, um passo de cada vez.</h1><p class="page-subtitle">Acompanhe o que acontece na chácara e cuide dos seus recursos com clareza.</p></div>
        <div class="dashboard-controls"><label class="month-control" for="dashboard-month">Mês de referência <input id="dashboard-month" type="month" value="${escapeHTML(month)}"></label>${workScopeControl("dashboard-work-scope")}</div>
      </div>
      <div class="section-title"><h2>Resumo financeiro</h2><p>Movimentações realizadas no mês</p></div>
      <section class="metric-grid" aria-label="Resumo financeiro do mês">
        ${metrics.map(([label, amount]) => `<article class="metric-card"><p class="metric-label">${escapeHTML(label)}</p><p class="metric-value ${label === "Saldo Financeiro Real" ? (amount < 0 ? "negative" : "positive") : ""}">${money(amount)}</p></article>`).join("")}
      </section>
      <div class="section-title"><h2>Economia e bem-estar</h2><p>Semana atual · metas sem acúmulo</p></div>
      <section class="metric-grid wellbeing-grid" aria-label="Economia e bem-estar semanal">
        <article class="metric-card wellbeing-card"><p class="metric-label">Economia estimada com alimentos próprios</p><p class="metric-value positive">${money(estimatedFoodSavings(month))}</p><p class="metric-hint">Consumo da família, separado das receitas financeiras.${warningCount ? ` ${warningCount} preço(s) de referência desatualizado(s).` : ""}</p></article>
        <article class="metric-card wellbeing-card"><p class="metric-label">Horas na chácara nesta semana</p><p class="metric-value">${cappedHours.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} <small>de ${weeklyGoal} h</small></p><div class="progress-track" role="progressbar" aria-label="Horas dedicadas nesta semana" aria-valuemin="0" aria-valuemax="${weeklyGoal}" aria-valuenow="${cappedHours}"><div class="progress-fill" style="width:${Math.min(100, weeklyGoal ? workMinutes / 60 / weeklyGoal * 100 : 0)}%"></div></div><div class="progress-caption"><span>0 h</span><span>${cappedHours >= weeklyGoal ? "Meta da semana concluída" : "Meta semanal · sem dívida acumulada"}</span></div></article>
        <article class="metric-card wellbeing-card"><p class="metric-label">Círculo de saúde semanal</p><div class="dashboard-health">${healthCircleSvg(aerobicGoal ? health.aerobic / aerobicGoal : 0)}<div><p class="metric-value">${Math.round(cappedAerobic)} <small>de ${aerobicGoal} min</small></p><p class="metric-hint">${health.strengthDays}/${strengthGoal} dias de fortalecimento</p></div></div><p class="metric-hint">Moderada ${health.moderateMinutes} min · Vigorosa ${health.vigorousMinutes} min</p></article>
      </section>
      <section class="dashboard-lower-grid">
        <article class="panel"><div class="panel-heading"><div><h2>Plantios ativos</h2><p>${activePlantings.length} lote(s) em andamento</p></div><a class="inline-link" href="#/plantios">Abrir plantios →</a></div>
          ${nextPlantings.length ? `<div class="mini-list">${nextPlantings.map((item) => `<div class="mini-row"><div><strong>${escapeHTML(item.cultura || "Plantio")}${item.variedade ? ` · ${escapeHTML(item.variedade)}` : ""}</strong><small>${escapeHTML(item.zona || "Zona não informada")} · ${escapeHTML(item.status || "Em desenvolvimento")}</small></div><span class="mini-date">${formatDate(item.previsaoColheita)}</span></div>`).join("")}</div>` : `<p class="empty-note">${activePlantings.length ? "Nenhuma previsão de colheita registrada." : "Cadastre um plantio para acompanhar os próximos lotes."}</p>`}
        </article>
        <article class="panel"><div class="panel-heading"><div><h2>Produção recente</h2><p>Colheitas e produção animal em ${escapeHTML(month)}</p></div></div>
          ${production.length ? `<div class="mini-list">${production.slice(0, 5).map((item) => `<div class="mini-row"><strong>${escapeHTML(item.name)}</strong><span class="production-total">${Number(item.quantity).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(item.unit)}</span></div>`).join("")}</div>` : `<p class="empty-note">Ainda não há produção registrada neste mês.</p>`}
        </article>
      </section>
      <div class="section-title"><h2>Construções e planejamento</h2><p>Pequenos passos no ritmo possível</p></div>
      <section class="dashboard-lower-grid">
        <article class="panel"><div class="panel-heading"><div><h2>Construções em andamento</h2><p>${activeConstructions.length} projeto(s) em execução</p></div><a class="inline-link" href="#/construcoes">Abrir construções →</a></div>
          ${activeConstructions.length ? `<div class="mini-list">${activeConstructions.slice(0, 4).map((item) => { const stats = constructionStats(item); return `<div class="mini-row"><div><strong>${escapeHTML(item.nome || "Projeto")}</strong><small>${stats.progress}% das etapas · ${money(stats.actual)} gastos / ${money(stats.estimated)} orçados</small></div><span class="mini-date">${stats.progress}%</span></div>`; }).join("")}</div>` : `<p class="empty-note">Nenhuma construção em andamento. Projetos suspensos ou simplificados continuam sendo parte do aprendizado.</p>`}
        </article>
        <article class="panel"><div class="panel-heading"><div><h2>Planejamento próximo</h2><p>Agenda para ${escapeHTML(month)}</p></div><a class="inline-link" href="#/planejamento">Abrir calendário →</a></div>
          ${upcomingPlans.length ? `<div class="mini-list">${upcomingPlans.map((item) => `<div class="mini-row"><div><strong>${escapeHTML(item.title || "")}</strong><small>${escapeHTML(item.type)}${item.date ? ` · ${formatDate(item.date)}` : ""}</small></div><span>${item.cost ? money(item.cost) : ""}</span></div>`).join("")}</div>` : `<p class="empty-note">Nenhuma atividade programada neste mês. Você pode planejar marcos sem compromisso rígido.</p>`}
        </article>
      </section>
      <div class="section-title"><h2>Movimentações recentes</h2><div class="section-filter">${creatorFilterMarkup("movements")}</div><a class="inline-link" href="#/financeiro">Ver financeiro →</a></div>
      <section class="panel"><div class="activity-list">${recent.length ? recent.map((item) => `<div class="activity-row"><div><p class="activity-title">${escapeHTML(item.descricao || item.categoria || "Movimentação")} ${creatorBadge(item)}</p><p class="activity-meta">${formatDate(item.data)} · ${item.origem === "chacara" ? "Chácara" : "Família"} · ${item.situacao === "prevista" ? "Prevista" : "Realizada"}</p></div><span class="activity-amount ${item.tipo === "entrada" ? "income" : "expense"}">${item.tipo === "entrada" ? "+" : "−"} ${money(item.valor)}</span></div>`).join("") : `<p class="empty-note">Ainda não há movimentações neste mês. Use <strong>Registro rápido</strong> para anotar uma entrada ou despesa.</p>`}</div></section>`;
    $("#dashboard-month").addEventListener("change", renderDashboard);
    bindWorkScope("dashboard-work-scope", renderDashboard);
  }

  function movementForm(item = {}) {
    const editing = Boolean(item.id);
    return `<section class="panel form-panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar movimentação" : "Nova movimentação"}</h2><p>Registre entradas e saídas da família ou da chácara.</p></div>${editing ? `<button class="button button-secondary small" type="button" id="cancel-movement-edit">Cancelar edição</button>` : ""}</div>
      <form id="movement-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="movement-date">Data</label><input id="movement-date" name="data" type="date" required value="${escapeHTML(item.data || today())}"></div>
        <div class="field"><label for="movement-type">Tipo</label><select id="movement-type" name="tipo" required><option value="entrada" ${item.tipo === "entrada" ? "selected" : ""}>Entrada</option><option value="saida" ${!item.tipo || item.tipo === "saida" ? "selected" : ""}>Saída</option></select></div>
        <div class="field"><label for="movement-origin">Origem</label><select id="movement-origin" name="origem" required><option value="familia" ${item.origem !== "chacara" ? "selected" : ""}>Família</option><option value="chacara" ${item.origem === "chacara" ? "selected" : ""}>Chácara</option></select></div>
        <div class="field"><label for="movement-category">Categoria</label><select id="movement-category" name="categoria" required>${CATEGORIES.map((category) => `<option ${item.categoria === category ? "selected" : ""}>${escapeHTML(category)}</option>`).join("")}</select></div>
        <div class="field"><label for="movement-zone">Zona da chácara <span>(opcional)</span></label><select id="movement-zone" name="zona"><option value="">Não se aplica</option>${(db.configuracoes.zonasChacara || ZONES).map((zone) => `<option value="${escapeHTML(zone)}" ${item.zona === zone ? "selected" : ""}>${escapeHTML(zone)}</option>`).join("")}</select></div>
        <div class="field"><label for="movement-plant">Insumo vinculado a plantio</label><select id="movement-plant" name="plantioId"><option value="">Sem vínculo</option>${db.plantios.map((plant) => `<option value="${escapeHTML(plant.id)}" ${item.plantioId === plant.id ? "selected" : ""}>${escapeHTML(plant.cultura || "Plantio")}${plant.variedade ? ` · ${escapeHTML(plant.variedade)}` : ""}</option>`).join("")}</select></div>
        <div class="field"><label for="movement-status">Situação</label><select id="movement-status" name="situacao"><option value="realizada" ${item.situacao !== "prevista" ? "selected" : ""}>Realizada</option><option value="prevista" ${item.situacao === "prevista" ? "selected" : ""}>Prevista</option></select></div>
        <div class="field"><label for="movement-value">Valor (R$)</label><input id="movement-value" name="valor" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00" value="${escapeHTML(item.valor ?? "")}"></div>
        ${paymentFields("movement", item, editing)}
        <div class="field full"><label for="movement-description">Descrição</label><input id="movement-description" name="descricao" maxlength="160" placeholder="Ex.: compra de sementes" value="${escapeHTML(item.descricao || "")}"></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${editing ? "Salvar alterações" : "Adicionar movimentação"}</button></div>
      </form>
    </section>`;
  }

  function renderFinance() {
    const month = $("#finance-month")?.value || monthNow();
    const origin = $("#finance-origin")?.value || "";
    const situation = $("#finance-situation")?.value || "";
    const paymentMethod = $("#finance-payment-method")?.value || "";
    let records = db.movimentacoes.filter((item) => String(item.data || "").slice(0, 7) === month);
    if (origin) records = records.filter((item) => item.origem === origin);
    if (situation) records = records.filter((item) => item.situacao === situation);
    if (paymentMethod) {
      records = records.filter((item) => item.tipo === "saida" && (PAYMENT_METHODS.includes(item.formaPagamento) ? item.formaPagamento : "Não informado") === paymentMethod);
    }
    records = filterByCreator(records, "movements");
    records.sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const edit = db.movimentacoes.find((item) => item.id === editingMovementId) || {};
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">CONTROLE DO DIA A DIA</p><h1>Financeiro</h1><p class="page-subtitle">Registre o que entra e sai, sem misturar previsões com valores realizados.</p></div></div>
      <div class="finance-layout">${movementForm(edit)}
        <section class="panel list-panel"><div class="panel-heading"><div><h2>Movimentações</h2><p>${records.length} registro(s) no período selecionado</p></div></div>
          <div class="filters">
            <div class="field"><label for="finance-month">Mês</label><input id="finance-month" type="month" value="${escapeHTML(month)}"></div>
            <div class="field"><label for="finance-origin">Origem</label><select id="finance-origin"><option value="">Todas</option><option value="familia" ${origin === "familia" ? "selected" : ""}>Família</option><option value="chacara" ${origin === "chacara" ? "selected" : ""}>Chácara</option></select></div>
            <div class="field"><label for="finance-situation">Situação</label><select id="finance-situation"><option value="">Todas</option><option value="realizada" ${situation === "realizada" ? "selected" : ""}>Realizada</option><option value="prevista" ${situation === "prevista" ? "selected" : ""}>Prevista</option></select></div>
            <div class="field"><label for="finance-payment-method">Forma de pagamento</label><select id="finance-payment-method"><option value="">Todas</option><option value="Não informado" ${paymentMethod === "Não informado" ? "selected" : ""}>Não informado</option>${PAYMENT_METHODS.map((method) => `<option value="${escapeHTML(method)}" ${paymentMethod === method ? "selected" : ""}>${escapeHTML(method)}</option>`).join("")}</select></div>
            ${creatorFilterMarkup("movements")}
          </div>
          <div class="record-list">${records.length ? records.map((item) => `<article class="record-card"><div><h3>${escapeHTML(item.descricao || item.categoria)} ${creatorBadge(item)}</h3><p>${formatDate(item.data)} · ${escapeHTML(item.categoria)} · ${item.origem === "chacara" ? "Chácara" : "Família"}${item.zona ? ` · ${escapeHTML(item.zona)}` : ""}</p><span class="badge ${item.situacao === "prevista" ? "planned" : ""}">${item.situacao === "prevista" ? "Prevista" : "Realizada"}</span> ${paymentBadge(item)}</div><strong class="record-value ${item.tipo === "entrada" ? "positive" : ""}">${item.tipo === "entrada" ? "+" : "−"} ${money(item.valor)}</strong><div class="record-actions"><button class="button button-secondary small" type="button" data-edit-movement="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-movement="${escapeHTML(item.id)}">Excluir</button></div></article>`).join("") : `<p class="empty-note">Nenhum lançamento corresponde a esses filtros.</p>`}</div>
        </section>
      </div>`;
    $("#movement-form").addEventListener("submit", saveMovement);
    bindPaymentFields("movement-type", "movement");
    $("#finance-month").addEventListener("change", renderFinance);
    $("#finance-origin").addEventListener("change", renderFinance);
    $("#finance-situation").addEventListener("change", renderFinance);
    $("#finance-payment-method").addEventListener("change", renderFinance);
    bindCreatorFilters();
    $("#cancel-movement-edit")?.addEventListener("click", () => { editingMovementId = null; renderFinance(); });
    $$("[data-edit-movement]").forEach((button) => button.addEventListener("click", () => { editingMovementId = button.dataset.editMovement; renderFinance(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    $$("[data-delete-movement]").forEach((button) => button.addEventListener("click", () => deleteMovement(button.dataset.deleteMovement)));
  }

  function saveMovement(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const id = form.dataset.id || uid();
    const existing = db.movimentacoes.find((item) => item.id === id);
    const record = { ...(existing || {}), ...Object.fromEntries(formData.entries()) };
    record.valor = Number(record.valor);
    record.id = id;
    if (record.tipo === "saida") {
      if (!existing) {
        record.formaPagamento = formData.get("formaPagamento") || "Dinheiro / Pix";
        record.condicaoPagamento = formData.get("condicaoPagamento") || "À vista";
        record.totalParcelas = record.condicaoPagamento === "Parcelado" ? Number(formData.get("totalParcelas")) : 1;
      } else {
        record.formaPagamento = formData.get("formaPagamento") || existing.formaPagamento;
      }
    } else {
      delete record.formaPagamento;
      delete record.condicaoPagamento;
      delete record.parcelaAtual;
      delete record.totalParcelas;
    }
    if (!record.zona) delete record.zona;
    if (!record.plantioId) delete record.plantioId;
    let savedRecords;
    try {
      savedRecords = movementRecords(record, existing);
    } catch (error) {
      showToast(error.message, true);
      return;
    }
    if (existing) db.movimentacoes = db.movimentacoes.map((item) => item.id === id ? savedRecords[0] : item);
    else db.movimentacoes.push(...savedRecords);
    saveDB();
    editingMovementId = null;
    renderFinance();
    showToast(existing ? "Movimentação atualizada." : savedRecords.length > 1 ? `${savedRecords.length} parcelas adicionadas.` : "Movimentação adicionada.");
  }

  function deleteMovement(id) {
    if (!window.confirm("Excluir esta movimentação?")) return;
    db.movimentacoes = db.movimentacoes.filter((item) => item.id !== id);
    saveDB();
    if (editingMovementId === id) editingMovementId = null;
    renderFinance();
    showToast("Movimentação excluída.");
  }

  function priceForm(item = {}) {
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${item.id ? "Editar preço" : "Novo preço de referência"}</h2><p>Compare preços observados no seu mercado local.</p></div>${item.id ? `<button class="button button-secondary small" type="button" id="cancel-price-edit">Cancelar</button>` : ""}</div>
      <form id="price-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field full"><label for="price-product">Produto</label><input id="price-product" name="produto" required maxlength="100" placeholder="Ex.: ovos caipira" value="${escapeHTML(item.produto || "")}"></div>
        <div class="field"><label for="price-value">Preço (R$)</label><input id="price-value" name="preco" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0,00" value="${escapeHTML(item.preco ?? "")}"></div>
        <div class="field"><label for="price-unit">Unidade de medida</label><input id="price-unit" name="unidade" required maxlength="30" placeholder="kg, dúzia, unidade" value="${escapeHTML(item.unidade || "")}"></div>
        <div class="field"><label for="price-store">Estabelecimento</label><input id="price-store" name="estabelecimento" maxlength="100" placeholder="Nome do mercado" value="${escapeHTML(item.estabelecimento || "")}"></div>
        <div class="field"><label for="price-date">Data da consulta</label><input id="price-date" name="dataConsulta" type="date" required value="${escapeHTML(item.dataConsulta || (item.id ? "" : today()))}"></div>
        <div class="field full"><label for="price-notes">Observações</label><textarea id="price-notes" name="observacoes" maxlength="500" placeholder="Marca, qualidade, promoção...">${escapeHTML(item.observacoes || "")}</textarea></div>
        ${creatorField(item)}
        <p class="form-note">Exemplos sem preço são apenas lembretes editáveis. Preencha o valor observado na sua região.</p>
        <div class="form-actions"><button class="button button-primary" type="submit">${item.id ? "Salvar alterações" : "Salvar preço"}</button></div>
      </form>
    </section>`;
  }

  function economyNavigation() {
    return `<div class="module-tabs" role="tablist" aria-label="Economia e relatórios">
      <button class="module-tab ${economyView === "precos" ? "is-active" : ""}" type="button" data-economy-view="precos" role="tab" aria-selected="${economyView === "precos"}">Preços de referência</button>
      <button class="module-tab ${economyView === "fechamento" ? "is-active" : ""}" type="button" data-economy-view="fechamento" role="tab" aria-selected="${economyView === "fechamento"}">Fechamento mensal</button>
    </div>`;
  }

  function bindEconomyNavigation() {
    $$("[data-economy-view]").forEach((button) => button.addEventListener("click", () => {
      economyView = button.dataset.economyView;
      if (economyView === "fechamento") renderClosing();
      else renderPrices();
    }));
  }

  function renderPrices() {
    if (economyView === "fechamento") {
      renderClosing();
      return;
    }
    const edit = db.precosMercado.find((item) => item.id === editingPriceId) || {};
    const records = filterByCreator(db.precosMercado.slice(), "prices").sort((a, b) => String(b.dataConsulta || "").localeCompare(String(a.dataConsulta || "")));
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">REFERÊNCIAS DA REGIÃO</p><h1>Economia e Preços</h1><p class="page-subtitle">Guarde valores observados e identifique quando está na hora de consultar novamente.</p></div></div>
      ${economyNavigation()}
      <div class="filters user-filter-row">${creatorFilterMarkup("prices")}</div>
      <div class="finance-layout">${priceForm(edit)}
        <section class="panel list-panel"><div class="panel-heading"><div><h2>Preços de referência</h2><p>${records.length} produto(s) acompanhado(s)</p></div></div>
          <div class="price-topline">Os preços são referências locais. Um alerta aparece quando a consulta tem mais de 60 dias.</div>
          <div class="record-list">${records.length ? records.map((item) => {
            const stale = Boolean(item.dataConsulta) && !dateIsRecent(item.dataConsulta, 60);
            return `<article class="record-card"><div><h3>${escapeHTML(item.produto)} ${creatorBadge(item)} ${stale ? `<span class="badge stale">Consultar novamente</span>` : ""}</h3><p>${escapeHTML(item.estabelecimento || "Estabelecimento não informado")} · ${item.dataConsulta ? `Consultado em ${formatDate(item.dataConsulta)}` : "Consulta não registrada"}</p>${item.observacoes ? `<p>${escapeHTML(item.observacoes)}</p>` : ""}</div><strong class="record-value">${item.preco === null || item.preco === "" || item.preco === undefined ? "—" : money(item.preco)}<small> / ${escapeHTML(item.unidade || "unid.")}</small></strong><div class="record-actions"><button class="button button-secondary small" type="button" data-edit-price="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-price="${escapeHTML(item.id)}">Excluir</button></div></article>`;
          }).join("") : `<p class="empty-note">Ainda não há preços de referência cadastrados.</p>`}</div>
        </section>
      </div>`;
    bindEconomyNavigation();
    bindCreatorFilters();
    $("#price-form").addEventListener("submit", savePrice);
    $("#cancel-price-edit")?.addEventListener("click", () => { editingPriceId = null; renderPrices(); });
    $$("[data-edit-price]").forEach((button) => button.addEventListener("click", () => { editingPriceId = button.dataset.editPrice; renderPrices(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    $$("[data-delete-price]").forEach((button) => button.addEventListener("click", () => deletePrice(button.dataset.deletePrice)));
  }

  function savePrice(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const id = form.dataset.id || uid();
    const data = Object.fromEntries(new FormData(form).entries());
    data.id = id;
    data.preco = data.preco === "" ? null : Number(data.preco);
    const old = db.precosMercado.find((item) => item.id === id);
    Object.assign(data, auditRecord(data, old, $("#price-form").elements.criadoPor?.value));
    if (old) db.precosMercado = db.precosMercado.map((item) => item.id === id ? data : item);
    else db.precosMercado.push(data);
    saveDB();
    editingPriceId = null;
    renderPrices();
    showToast(old ? "Preço atualizado." : "Preço salvo.");
  }

  function deletePrice(id) {
    if (!window.confirm("Excluir este preço de referência?")) return;
    db.precosMercado = db.precosMercado.filter((item) => item.id !== id);
    saveDB();
    if (editingPriceId === id) editingPriceId = null;
    renderPrices();
    showToast("Preço removido.");
  }

  function syncLinkedMovement(record, linkType, fields) {
    const linkedId = linkType.includes("venda") ? record.financeiroVendaId : record.financeiroCustoId;
    const existing = db.movimentacoes.find((item) =>
      (linkedId && item.id === linkedId) ||
      (item.vinculoTipo === linkType && item.vinculoId === record.id)
    );
    if (!(Number(fields.valor) > 0)) {
      if (existing) db.movimentacoes = db.movimentacoes.filter((item) => item.id !== existing.id);
      return "";
    }
    const movement = {
      ...(existing || {}),
      ...fields,
      id: existing?.id || uid(),
      origem: "chacara",
      situacao: "realizada",
      vinculoTipo: linkType,
      vinculoId: record.id
    };
    Object.assign(movement, auditRecord(movement, existing, existing ? creatorOf(existing) : activeUser));
    if (existing) db.movimentacoes = db.movimentacoes.map((item) => item.id === existing.id ? movement : item);
    else db.movimentacoes.push(movement);
    return movement.id;
  }

  function plantForm(item = {}) {
    const editing = Boolean(item.id);
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar plantio" : "Cadastrar plantio"}</h2><p>Identifique o lote, o manejo e os custos iniciais.</p></div>${editing ? `<button class="button button-secondary small" type="button" id="cancel-plant-edit">Cancelar</button>` : ""}</div>
      <form id="plant-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="plant-culture">Cultura</label><input id="plant-culture" name="cultura" required maxlength="100" placeholder="Ex.: Mandioca" value="${escapeHTML(item.cultura || "")}"></div>
        <div class="field"><label for="plant-variety">Variedade</label><input id="plant-variety" name="variedade" maxlength="100" placeholder="Ex.: amarela" value="${escapeHTML(item.variedade || "")}"></div>
        <div class="field"><label for="plant-zone">Zona da chácara</label><select id="plant-zone" name="zona" required>${(db.configuracoes.zonasChacara || ZONES).map((zone) => `<option value="${escapeHTML(zone)}" ${item.zona === zone ? "selected" : ""}>${escapeHTML(zone)}</option>`).join("")}</select></div>
        <div class="field"><label for="plant-area">Área utilizada (m²)</label><input id="plant-area" name="areaM2" type="number" min="0" step="0.1" placeholder="0" value="${escapeHTML(item.areaM2 ?? "")}"></div>
        <div class="field"><label for="plant-date">Data de plantio</label><input id="plant-date" name="dataPlantio" type="date" required value="${escapeHTML(item.dataPlantio || today())}"></div>
        <div class="field"><label for="plant-harvest-date">Previsão de colheita</label><input id="plant-harvest-date" name="previsaoColheita" type="date" value="${escapeHTML(item.previsaoColheita || "")}"></div>
        <div class="field"><label for="plant-quantity">Sementes / mudas</label><input id="plant-quantity" name="quantidadePlantada" type="number" min="0" step="1" placeholder="Quantidade" value="${escapeHTML(item.quantidadePlantada ?? "")}"></div>
        <div class="field"><label for="plant-seed-unit">Unidade</label><input id="plant-seed-unit" name="unidadePlantada" maxlength="30" placeholder="sementes, mudas..." value="${escapeHTML(item.unidadePlantada || "")}"></div>
        <div class="field"><label for="plant-cost">Custo inicial (R$)</label><input id="plant-cost" name="custoInicial" type="number" min="0" step="0.01" value="${escapeHTML(item.custoInicial ?? 0)}"></div>
        <div class="field"><label for="plant-hours">Horas acumuladas antes dos registros vinculados</label><input id="plant-hours" name="horasTrabalho" type="number" min="0" step="0.1" value="${escapeHTML(item.horasTrabalho ?? 0)}"></div>
        <div class="field"><label for="plant-status">Status</label><select id="plant-status" name="status"><option ${item.status === "Planejado" ? "selected" : ""}>Planejado</option><option ${!item.status || item.status === "Em desenvolvimento" ? "selected" : ""}>Em desenvolvimento</option><option ${item.status === "Colhendo" ? "selected" : ""}>Colhendo</option><option ${item.status === "Encerrado" ? "selected" : ""}>Encerrado</option></select></div>
        <div class="field full"><label class="checkbox-field"><input name="lancarCustoFinanceiro" type="checkbox" value="true" ${item.financeiroCustoId ? "checked" : ""}> Lançar / atualizar o custo inicial como despesa da chácara no Financeiro</label></div>
        <div class="field full"><label for="plant-notes">Observações do solo / manejo</label><textarea id="plant-notes" name="observacoes" maxlength="1000" placeholder="Solo, adubação, irrigação e cuidados">${escapeHTML(item.observacoes || "")}</textarea></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${editing ? "Salvar plantio" : "Adicionar plantio"}</button></div>
      </form>
    </section>`;
  }

  function harvestForm(item = {}) {
    const editing = Boolean(item.id);
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar colheita" : "Registrar colheita"}</h2><p>Distribua toda a quantidade colhida entre os destinos.</p></div>${editing ? `<button class="button button-secondary small" type="button" id="cancel-harvest-edit">Cancelar</button>` : ""}</div>
      <form id="harvest-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field full"><label for="harvest-plant">Plantio</label><select id="harvest-plant" name="plantioId" required>${db.plantios.map((plant) => `<option value="${escapeHTML(plant.id)}" ${item.plantioId === plant.id ? "selected" : ""}>${escapeHTML(plant.cultura || "Plantio")}${plant.variedade ? ` · ${escapeHTML(plant.variedade)}` : ""} · ${escapeHTML(plant.zona || "Zona")}</option>`).join("")}</select></div>
        <div class="field"><label for="harvest-date">Data</label><input id="harvest-date" name="data" type="date" required value="${escapeHTML(item.data || today())}"></div>
        <div class="field"><label for="harvest-quantity">Quantidade colhida</label><input id="harvest-quantity" name="quantidade" type="number" min="0.01" step="0.01" required value="${escapeHTML(item.quantidade ?? "")}"></div>
        <div class="field"><label for="harvest-unit">Unidade</label><select id="harvest-unit" name="unidade">${["kg", "unidade", "espiga", "dúzia", "maço"].map((unit) => `<option ${item.unidade === unit ? "selected" : ""}>${unit}</option>`).join("")}</select></div>
        <div class="field"><label for="harvest-family">Consumo da família</label><input id="harvest-family" name="consumoFamilia" type="number" min="0" step="0.01" value="${escapeHTML(item.consumoFamilia ?? 0)}"></div>
        <div class="field"><label for="harvest-sold">Quantidade vendida</label><input id="harvest-sold" name="quantidadeVendida" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadeVendida ?? 0)}"></div>
        <div class="field"><label for="harvest-sale-value">Valor recebido pela venda (R$)</label><input id="harvest-sale-value" name="valorVenda" type="number" min="0" step="0.01" value="${escapeHTML(item.valorVenda ?? 0)}"></div>
        <div class="field"><label for="harvest-animal">Alimentação animal</label><input id="harvest-animal" name="quantidadeAlimentacaoAnimal" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadeAlimentacaoAnimal ?? 0)}"></div>
        <div class="field"><label for="harvest-stored">Armazenada</label><input id="harvest-stored" name="quantidadeArmazenada" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadeArmazenada ?? 0)}"></div>
        <div class="field"><label for="harvest-loss">Perdida</label><input id="harvest-loss" name="quantidadePerdida" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadePerdida ?? 0)}"></div>
        <div class="field full"><label class="checkbox-field"><input name="lancarVendaFinanceiro" type="checkbox" value="true" ${item.financeiroVendaId || item.lancarVendaFinanceiro ? "checked" : ""}> Lançar / atualizar o valor vendido como receita da chácara no Financeiro</label></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit" ${db.plantios.length ? "" : "disabled"}>${editing ? "Salvar colheita" : "Salvar colheita"}</button></div>
      </form>
    </section>`;
  }

  function renderPlantings() {
    const editingPlant = db.plantios.find((item) => item.id === editingPlantId) || {};
    const editingHarvest = db.colheitas.find((item) => item.id === editingHarvestId) || {};
    const harvests = filterByCreator(db.colheitas.slice(), "harvests").sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const plants = filterByCreator(db.plantios.slice(), "plantings");
    const active = db.plantios.filter((item) => normalize(item.status) !== "encerrado");
    const totalSales = db.colheitas.reduce((sum, item) => sum + Number(item.valorVenda || 0), 0);
    const totalSavings = db.colheitas.reduce((sum, item) => sum + harvestEconomy(item).amount, 0);
    const totalCosts = db.plantios.reduce((sum, item) => sum + plantCosts(item), 0);
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">CANTEIROS, LOTES E PRODUÇÃO</p><h1>Plantios e Colheitas</h1><p class="page-subtitle">Acompanhe ciclos e destinos sem misturar economia familiar com receitas financeiras.</p></div></div>
      <section class="metric-grid module-summary">
        <article class="metric-card"><p class="metric-label">Plantios ativos</p><p class="metric-value">${active.length}</p></article>
        <article class="metric-card"><p class="metric-label">Custo total dos plantios</p><p class="metric-value">${money(totalCosts)}</p></article>
        <article class="metric-card"><p class="metric-label">Colheitas registradas</p><p class="metric-value">${db.colheitas.length}</p></article>
        <article class="metric-card"><p class="metric-label">Receita de vendas</p><p class="metric-value">${money(totalSales)}</p></article>
        <article class="metric-card"><p class="metric-label">Economia familiar estimada</p><p class="metric-value positive">${money(totalSavings)}</p></article>
      </section>
      <div class="module-layout">${plantForm(editingPlant)}${harvestForm(editingHarvest)}</div>
      <div class="section-title"><h2>Lotes de plantio</h2><div class="section-filter">${creatorFilterMarkup("plantings")}</div><p>${plants.length} lote(s) cadastrados</p></div>
      <section class="plant-card-grid">${plants.length ? plants.map(renderPlantCard).join("") : `<p class="empty-note">Ainda não há plantios para este filtro. Cadastre o primeiro lote acima.</p>`}</section>
      <div class="section-title"><h2>Histórico de colheitas</h2><div class="section-filter">${creatorFilterMarkup("harvests")}</div><p>${harvests.length} registro(s)</p></div>
      <section class="panel"><div class="record-list">${harvests.length ? harvests.map(renderHarvestRow).join("") : `<p class="empty-note">As colheitas registradas aparecerão aqui.</p>`}</div></section>`;
    $("#plant-form").addEventListener("submit", savePlant);
    $("#harvest-form").addEventListener("submit", saveHarvest);
    bindCreatorFilters();
    $("#cancel-plant-edit")?.addEventListener("click", () => { editingPlantId = null; renderPlantings(); });
    $("#cancel-harvest-edit")?.addEventListener("click", () => { editingHarvestId = null; renderPlantings(); });
    $$("[data-edit-plant]").forEach((button) => button.addEventListener("click", () => { editingPlantId = button.dataset.editPlant; renderPlantings(); }));
    $$("[data-delete-plant]").forEach((button) => button.addEventListener("click", () => deletePlant(button.dataset.deletePlant)));
    $$("[data-add-harvest]").forEach((button) => button.addEventListener("click", () => {
      editingHarvestId = null;
      renderPlantings();
      $("#harvest-plant").value = button.dataset.addHarvest;
      $("#harvest-form").scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    $$("[data-edit-harvest]").forEach((button) => button.addEventListener("click", () => { editingHarvestId = button.dataset.editHarvest; renderPlantings(); }));
    $$("[data-delete-harvest]").forEach((button) => button.addEventListener("click", () => deleteHarvest(button.dataset.deleteHarvest)));
  }

  function renderPlantCard(plant) {
    const harvests = plantHarvests(plant.id);
    const produced = harvests.reduce((sum, item) => sum + Number(item.quantidade || 0), 0);
    const lost = harvests.reduce((sum, item) => sum + Number(item.quantidadePerdida || 0), 0);
    const cost = plantCosts(plant);
    const sales = harvests.reduce((sum, item) => sum + Number(item.valorVenda || 0), 0);
    const savings = harvests.reduce((sum, item) => sum + harvestEconomy(item).amount, 0);
    const loggedHours = linkedPlantActivities(plant.id).reduce((sum, item) => sum + activityMinutes(item), 0) / 60;
    const initialHours = Number(plant.horasTrabalho || 0);
    const costPerUnit = produced ? cost / produced : 0;
    const warning = harvests.some((item) => harvestEconomy(item).stale);
    return `<article class="panel plant-card">
      <div class="plant-card-heading"><div><span class="badge">${escapeHTML(plant.status || "Em desenvolvimento")}</span> ${creatorBadge(plant)}<h3>${escapeHTML(plant.cultura || "Plantio")}${plant.variedade ? ` <small>· ${escapeHTML(plant.variedade)}</small>` : ""}</h3><p>${escapeHTML(plant.zona || "Zona não informada")} · ${escapeHTML(plant.areaM2 || 0)} m² · plantado ${formatDate(plant.dataPlantio)}</p></div><strong class="plant-next-date">${plant.previsaoColheita ? `Previsto ${formatDate(plant.previsaoColheita)}` : "Sem previsão"}</strong></div>
      <div class="plant-stat-grid"><div><small>Custo total</small><strong>${money(cost)}</strong></div><div><small>Produção</small><strong>${produced.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</strong></div><div><small>Custo / unidade</small><strong>${produced ? money(costPerUnit) : "—"}</strong></div><div><small>Perdas</small><strong>${produced ? `${(lost / produced * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—"}</strong></div><div><small>Vendas</small><strong>${money(sales)}</strong></div><div><small>Economia da família</small><strong>${money(savings)} ${warning ? `<span class="stale-inline" title="Preço de referência com mais de 60 dias">⚠ preço antigo</span>` : ""}</strong></div></div>
      <p class="plant-hours">Trabalho acumulado: ${(initialHours + loggedHours).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h${plant.observacoes ? ` · ${escapeHTML(plant.observacoes)}` : ""}</p>
      <div class="record-actions"><button class="button button-secondary small" type="button" data-edit-plant="${escapeHTML(plant.id)}">Editar</button><button class="button button-secondary small" type="button" data-add-harvest="${escapeHTML(plant.id)}">Registrar colheita</button><button class="button button-danger small" type="button" data-delete-plant="${escapeHTML(plant.id)}">Excluir</button></div>
    </article>`;
  }

  function renderHarvestRow(item) {
    const plant = harvestPlant(item);
    const estimate = harvestEconomy(item);
    const destination = [
      `Família ${Number(item.consumoFamilia || 0)}`,
      `Venda ${Number(item.quantidadeVendida || 0)}`,
      `Animais ${Number(item.quantidadeAlimentacaoAnimal || 0)}`,
      `Armazenado ${Number(item.quantidadeArmazenada || 0)}`,
      `Perda ${Number(item.quantidadePerdida || 0)}`
    ].join(" · ");
    return `<article class="record-card"><div><h3>${escapeHTML(plant?.cultura || item.cultura || "Plantio removido")} · ${formatDate(item.data)} ${creatorBadge(item)}</h3><p>${Number(item.quantidade || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(item.unidade || "")} · ${destination}</p><p>Economia familiar estimada: ${money(estimate.amount)}${estimate.stale ? " · ⚠ preço de referência com mais de 60 dias" : ""}</p></div><strong class="record-value">${money(item.valorVenda || 0)}<small> em vendas</small></strong><div class="record-actions"><button class="button button-secondary small" type="button" data-edit-harvest="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-harvest="${escapeHTML(item.id)}">Excluir</button></div></article>`;
  }

  function savePlant(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id || uid();
    const old = db.plantios.find((item) => item.id === id);
    const record = auditRecord({
      ...(old || {}),
      ...values,
      id,
      areaM2: Number(values.areaM2 || 0),
      quantidadePlantada: Number(values.quantidadePlantada || 0),
      custoInicial: Number(values.custoInicial || 0),
      horasTrabalho: Number(values.horasTrabalho || 0),
    }, old, values.criadoPor);
    delete record.lancarCustoFinanceiro;
    if (values.lancarCustoFinanceiro === "true") {
      record.financeiroCustoId = syncLinkedMovement(record, "plantio-custo-inicial", {
        data: record.dataPlantio || today(), tipo: "saida", categoria: "Insumos/Solo",
        valor: record.custoInicial, descricao: `Custo inicial · ${record.cultura}`,
        plantioId: id
      });
    }
    if (old) db.plantios = db.plantios.map((item) => item.id === id ? record : item);
    else db.plantios.push(record);
    saveDB();
    editingPlantId = null;
    renderPlantings();
    showToast(old ? "Plantio atualizado." : "Plantio cadastrado.");
  }

  function saveHarvest(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const quantity = Number(values.quantidade || 0);
    const allocations = ["consumoFamilia", "quantidadeVendida", "quantidadeAlimentacaoAnimal", "quantidadeArmazenada", "quantidadePerdida"].reduce((sum, key) => sum + Number(values[key] || 0), 0);
    if (Math.abs(quantity - allocations) > 0.001) {
      showToast("A soma dos destinos deve ser igual à quantidade colhida.", true);
      return;
    }
    const id = form.dataset.id || uid();
    const old = db.colheitas.find((item) => item.id === id);
    const record = auditRecord({
      ...(old || {}),
      ...values,
      id,
      quantidade: quantity,
      consumoFamilia: Number(values.consumoFamilia || 0),
      quantidadeVendida: Number(values.quantidadeVendida || 0),
      valorVenda: Number(values.valorVenda || 0),
      quantidadeAlimentacaoAnimal: Number(values.quantidadeAlimentacaoAnimal || 0),
      quantidadeArmazenada: Number(values.quantidadeArmazenada || 0),
      quantidadePerdida: Number(values.quantidadePerdida || 0),
      lancarVendaFinanceiro: values.lancarVendaFinanceiro === "true",
    }, old, values.criadoPor);
    if (record.lancarVendaFinanceiro) {
      record.financeiroVendaId = syncLinkedMovement(record, "colheita-venda", {
        data: record.data, tipo: "entrada", categoria: "Venda de Produção",
        valor: record.valorVenda, descricao: `Venda de colheita · ${harvestPlant(record)?.cultura || "produção"}`
      });
    }
    if (old) db.colheitas = db.colheitas.map((item) => item.id === id ? record : item);
    else db.colheitas.push(record);
    saveDB();
    editingHarvestId = null;
    renderPlantings();
    showToast(old ? "Colheita atualizada." : "Colheita registrada.");
  }

  function deletePlant(id) {
    const plant = db.plantios.find((item) => item.id === id);
    if (!plant) return;
    if (plantHarvests(id).length || linkedPlantActivities(id).length) {
      showToast("Este plantio tem colheitas ou atividades vinculadas. Altere o status para Encerrado para preservar o histórico.", true);
      return;
    }
    if (!window.confirm("Excluir este plantio? Lançamentos financeiros vinculados permanecerão no Financeiro.")) return;
    db.plantios = db.plantios.filter((item) => item.id !== id);
    db.movimentacoes = db.movimentacoes.map((item) => item.plantioId === id
      ? auditRecord({ ...item, plantioId: undefined, vinculoTipo: undefined, vinculoId: undefined }, item, creatorOf(item))
      : item);
    saveDB();
    renderPlantings();
    showToast("Plantio excluído.");
  }

  function deleteHarvest(id) {
    if (!window.confirm("Excluir esta colheita? Um eventual lançamento financeiro vinculado permanecerá no Financeiro.")) return;
    db.colheitas = db.colheitas.filter((item) => item.id !== id);
    saveDB();
    if (editingHarvestId === id) editingHarvestId = null;
    renderPlantings();
    showToast("Colheita excluída.");
  }

  function creationForm(item = {}) {
    const editing = Boolean(item.id);
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar criação" : "Cadastrar criação"}</h2><p>Cadastre o lote e sua localização.</p></div>${editing ? `<button class="button button-secondary small" id="cancel-creation-edit" type="button">Cancelar</button>` : ""}</div>
      <form id="creation-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="creation-type">Tipo de criação</label><input id="creation-type" name="tipoCriacao" required maxlength="100" placeholder="Ex.: Galinhas poedeiras" value="${escapeHTML(item.tipoCriacao || "")}"></div>
        <div class="field"><label for="creation-count">Quantidade de animais</label><input id="creation-count" name="quantidadeAnimais" type="number" min="0" step="1" required value="${escapeHTML(item.quantidadeAnimais ?? "")}"></div>
        <div class="field"><label for="creation-date">Data de entrada / início</label><input id="creation-date" name="dataInicio" type="date" required value="${escapeHTML(item.dataInicio || today())}"></div>
        <div class="field"><label for="creation-zone">Zona</label><select id="creation-zone" name="zona" required>${(db.configuracoes.zonasChacara || ZONES).map((zone) => `<option value="${escapeHTML(zone)}" ${item.zona === zone ? "selected" : ""}>${escapeHTML(zone)}</option>`).join("")}</select></div>
        <div class="field"><label for="creation-status">Status</label><select id="creation-status" name="status"><option ${item.status === "Planejada" ? "selected" : ""}>Planejada</option><option ${!item.status || item.status === "Ativa" ? "selected" : ""}>Ativa</option><option ${item.status === "Encerrada" ? "selected" : ""}>Encerrada</option></select></div>
        <div class="field full"><label for="creation-notes">Observações</label><textarea id="creation-notes" name="observacoes" maxlength="1000" placeholder="Raça, cuidados, manejo...">${escapeHTML(item.observacoes || "")}</textarea></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${editing ? "Salvar criação" : "Adicionar criação"}</button></div>
      </form>
    </section>`;
  }

  function animalProductionForm(item = {}) {
    const editing = Boolean(item.id);
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar produção e manejo" : "Registrar produção / manejo"}</h2><p>Custos de alimento próprio são transferência interna, não despesa.</p></div>${editing ? `<button class="button button-secondary small" id="cancel-animal-edit" type="button">Cancelar</button>` : ""}</div>
      <form id="animal-production-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field full"><label for="animal-creation">Criação vinculada</label><select id="animal-creation" name="criacaoId" required>${db.criacoes.map((creation) => `<option value="${escapeHTML(creation.id)}" ${item.criacaoId === creation.id ? "selected" : ""}>${escapeHTML(creation.tipoCriacao || "Criação")} · ${escapeHTML(creation.zona || "Zona")}</option>`).join("")}</select></div>
        <div class="field"><label for="animal-date">Data</label><input id="animal-date" name="data" type="date" required value="${escapeHTML(item.data || today())}"></div>
        <div class="field"><label for="animal-product">Produto</label><input id="animal-product" name="produto" required maxlength="100" placeholder="Ex.: Ovos" value="${escapeHTML(item.produto || "")}"></div>
        <div class="field"><label for="animal-quantity">Quantidade produzida</label><input id="animal-quantity" name="quantidade" type="number" min="0.01" step="0.01" required value="${escapeHTML(item.quantidade ?? "")}"></div>
        <div class="field"><label for="animal-unit">Unidade</label><select id="animal-unit" name="unidade">${["dúzia", "unidade"].map((unit) => `<option ${item.unidade === unit ? "selected" : ""}>${unit}</option>`).join("")}</select></div>
        <div class="field"><label for="animal-family">Consumo da família</label><input id="animal-family" name="consumoFamilia" type="number" min="0" step="0.01" value="${escapeHTML(item.consumoFamilia ?? 0)}"></div>
        <div class="field"><label for="animal-sold">Quantidade vendida</label><input id="animal-sold" name="quantidadeVendida" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadeVendida ?? 0)}"></div>
        <div class="field"><label for="animal-sale-value">Valor recebido (R$)</label><input id="animal-sale-value" name="valorVenda" type="number" min="0" step="0.01" value="${escapeHTML(item.valorVenda ?? 0)}"></div>
        <div class="field"><label for="animal-stored">Quantidade armazenada</label><input id="animal-stored" name="quantidadeArmazenada" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadeArmazenada ?? 0)}"></div>
        <div class="field"><label for="animal-loss">Quantidade perdida</label><input id="animal-loss" name="quantidadePerdida" type="number" min="0" step="0.01" value="${escapeHTML(item.quantidadePerdida ?? 0)}"></div>
        <div class="field"><label for="animal-external-cost">Ração / manutenção comprada fora (R$)</label><input id="animal-external-cost" name="custoExterno" type="number" min="0" step="0.01" value="${escapeHTML(item.custoExterno ?? 0)}"></div>
        <div class="field"><label for="animal-home-feed">Alimento próprio transferido aos animais</label><input id="animal-home-feed" name="alimentoProprioQuantidade" type="number" min="0" step="0.01" value="${escapeHTML(item.alimentoProprioQuantidade ?? 0)}"></div>
        <div class="field"><label for="animal-minutes">Minutos dedicados ao manejo</label><input id="animal-minutes" name="minutosManejo" type="number" min="0" step="1" value="${escapeHTML(item.minutosManejo ?? 0)}"></div>
        <div class="field full"><p class="form-note">Alimento produzido na chácara é registrado apenas como transferência interna e não cria uma despesa financeira.</p></div>
        <div class="field"><label class="checkbox-field"><input name="lancarVendaFinanceiro" type="checkbox" value="true" ${item.financeiroVendaId || item.lancarVendaFinanceiro ? "checked" : ""}> Lançar venda no Financeiro</label></div>
        <div class="field"><label class="checkbox-field"><input name="lancarCustoFinanceiro" type="checkbox" value="true" ${item.financeiroCustoId || item.lancarCustoFinanceiro ? "checked" : ""}> Lançar custo externo no Financeiro</label></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit" ${db.criacoes.length ? "" : "disabled"}>${editing ? "Salvar produção" : "Salvar produção"}</button></div>
      </form>
    </section>`;
  }

  function groupAnimalProduction(rows) {
    const groups = new Map();
    rows.forEach((item) => {
      const product = item.produto || "Produção";
      const unit = item.unidade || "unidade";
      const key = `${normalize(product)}|${normalizedUnit(unit)}`;
      const group = groups.get(key) || { produto: product, unidade: unit, quantidade: 0, custo: 0 };
      group.quantidade += Number(item.quantidade || 0);
      group.custo += Number(item.custoExterno || 0);
      groups.set(key, group);
    });
    return Array.from(groups.values()).sort((a, b) => normalize(a.produto).localeCompare(normalize(b.produto)));
  }

  function renderAnimals(month = $("#animal-month")?.value || monthNow()) {
    selectedAnimalMonth = month;
    const editingCreation = db.criacoes.find((item) => item.id === editingCreationId) || {};
    const editingProduction = db.producaoAnimal.find((item) => item.id === editingAnimalProductionId) || {};
    const productions = filterByCreator(filteredByMonth(db.producaoAnimal, month).slice(), "animalProduction").sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const creations = filterByCreator(db.criacoes, "animals");
    const productionGroups = groupAnimalProduction(productions);
    const cost = productions.reduce((sum, item) => sum + Number(item.custoExterno || 0), 0);
    const savings = productions.reduce((sum, item) => sum + animalEconomy(item).amount, 0);
    const sales = productions.reduce((sum, item) => sum + Number(item.valorVenda || 0), 0);
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">CUIDADO E PRODUÇÃO</p><h1>Criações e Produção Animal</h1><p class="page-subtitle">Acompanhe lotes, produção, manejo, custos externos e consumo da família.</p></div><label class="month-control" for="animal-month">Período <input id="animal-month" type="month" value="${escapeHTML(month)}"></label></div>
      <section class="metric-grid module-summary">
        <article class="metric-card"><p class="metric-label">Produção no período</p><p class="metric-value">${productionGroups.length} <small>produto(s)</small></p><p class="metric-hint">${productionGroups.map((group) => `${escapeHTML(group.produto)}: ${group.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(group.unidade)}`).join(" · ") || "Sem registros no período."}</p></article>
        <article class="metric-card"><p class="metric-label">Custos externos</p><p class="metric-value">${money(cost)}</p></article>
        <article class="metric-card"><p class="metric-label">Economia familiar estimada</p><p class="metric-value positive">${money(savings)}</p></article>
        <article class="metric-card"><p class="metric-label">Receita de vendas</p><p class="metric-value">${money(sales)}</p></article>
      </section>
      <div class="module-layout">${creationForm(editingCreation)}${animalProductionForm(editingProduction)}</div>
      <div class="section-title"><h2>Criações cadastradas</h2><div class="section-filter">${creatorFilterMarkup("animals")}</div><p>${creations.length} lote(s)</p></div>
      <section class="plant-card-grid">${creations.length ? creations.map(renderCreationCard).join("") : `<p class="empty-note">Cadastre a primeira criação para registrar sua produção.</p>`}</section>
      <div class="section-title"><h2>Produção e manejo no período</h2><div class="section-filter">${creatorFilterMarkup("animalProduction")}</div><p>${productions.length} registro(s)</p></div>
      <section class="panel"><div class="record-list">${productions.length ? productions.map(renderAnimalProductionRow).join("") : `<p class="empty-note">A produção registrada aparecerá aqui.</p>`}</div></section>`;
    $("#creation-form").addEventListener("submit", saveCreation);
    $("#animal-production-form").addEventListener("submit", saveAnimalProduction);
    $("#animal-month").addEventListener("change", (event) => renderAnimals(event.target.value));
    bindCreatorFilters();
    $("#cancel-creation-edit")?.addEventListener("click", () => { editingCreationId = null; renderAnimals(selectedAnimalMonth); });
    $("#cancel-animal-edit")?.addEventListener("click", () => { editingAnimalProductionId = null; renderAnimals(selectedAnimalMonth); });
    $$("[data-edit-creation]").forEach((button) => button.addEventListener("click", () => { editingCreationId = button.dataset.editCreation; renderAnimals(selectedAnimalMonth); }));
    $$("[data-delete-creation]").forEach((button) => button.addEventListener("click", () => deleteCreation(button.dataset.deleteCreation)));
    $$("[data-add-animal-production]").forEach((button) => button.addEventListener("click", () => {
      editingAnimalProductionId = null;
      renderAnimals(selectedAnimalMonth);
      $("#animal-creation").value = button.dataset.addAnimalProduction;
      $("#animal-production-form").scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    $$("[data-edit-animal-production]").forEach((button) => button.addEventListener("click", () => { editingAnimalProductionId = button.dataset.editAnimalProduction; renderAnimals(selectedAnimalMonth); }));
    $$("[data-delete-animal-production]").forEach((button) => button.addEventListener("click", () => deleteAnimalProduction(button.dataset.deleteAnimalProduction)));
  }

  function renderCreationCard(item) {
    const production = db.producaoAnimal.filter((record) => record.criacaoId === item.id);
    const externalCosts = production.reduce((sum, record) => sum + Number(record.custoExterno || 0), 0);
    const sales = production.reduce((sum, record) => sum + Number(record.valorVenda || 0), 0);
    const savings = production.reduce((sum, record) => sum + animalEconomy(record).amount, 0);
    const linkedActivityMinutes = db.atividadesFisicas.filter((activity) => activity.vinculoTipo === "criacao" && activity.vinculoId === item.id).reduce((sum, activity) => sum + activityMinutes(activity), 0);
    const productionMinutes = production.reduce((sum, record) => sum + Number(record.minutosManejo || 0), 0);
    const groupedProduction = groupAnimalProduction(production);
    const productionSummary = groupedProduction.map((group) => `${group.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(group.unidade)} ${escapeHTML(group.produto)}`);
    const costGroups = groupedProduction.map((group) => `${escapeHTML(group.produto)} / ${escapeHTML(group.unidade)}: ${group.quantidade ? money(group.custo / group.quantidade) : "—"}`);
    return `<article class="panel plant-card"><div class="plant-card-heading"><div><span class="badge">${escapeHTML(item.status || "Ativa")}</span> ${creatorBadge(item)}<h3>${escapeHTML(item.tipoCriacao || "Criação")}</h3><p>${escapeHTML(item.quantidadeAnimais || 0)} animais · ${escapeHTML(item.zona || "Zona não informada")} · início ${formatDate(item.dataInicio)}</p></div></div>
      <div class="plant-stat-grid"><div><small>Produção acumulada</small><strong>${productionSummary.join(" · ") || "—"}</strong></div><div><small>Custo externo total</small><strong>${money(externalCosts)}</strong></div><div><small>Economia familiar</small><strong>${money(savings)}</strong></div><div><small>Receita de vendas</small><strong>${money(sales)}</strong></div><div><small>Minutos de manejo nos registros</small><strong>${productionMinutes}</strong></div><div><small>Atividades vinculadas</small><strong>${linkedActivityMinutes} min</strong></div></div>
      <p class="plant-hours">Custo por unidade: ${costGroups.join(" · ") || "sem produção registrada"}.</p>
      ${item.observacoes ? `<p class="plant-hours">${escapeHTML(item.observacoes)}</p>` : ""}
      <div class="record-actions"><button class="button button-secondary small" type="button" data-edit-creation="${escapeHTML(item.id)}">Editar</button><button class="button button-secondary small" type="button" data-add-animal-production="${escapeHTML(item.id)}">Registrar produção</button><button class="button button-danger small" type="button" data-delete-creation="${escapeHTML(item.id)}">Excluir</button></div>
    </article>`;
  }

  function renderAnimalProductionRow(item) {
    const creation = db.criacoes.find((entry) => entry.id === item.criacaoId);
    const estimate = animalEconomy(item);
    const unitCost = Number(item.quantidade) ? Number(item.custoExterno || 0) / Number(item.quantidade) : 0;
    return `<article class="record-card"><div><h3>${escapeHTML(item.produto || "Produção")} · ${formatDate(item.data)} ${creatorBadge(item)}</h3><p>${escapeHTML(creation?.tipoCriacao || "Criação removida")} · ${Number(item.quantidade || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(item.unidade || "")} · Custo externo ${money(item.custoExterno || 0)} (${money(unitCost)} / unidade)</p><p>Família ${Number(item.consumoFamilia || 0)} · Vendido ${Number(item.quantidadeVendida || 0)} · Armazenado ${Number(item.quantidadeArmazenada || 0)} · Perda ${Number(item.quantidadePerdida || 0)}</p><p>Economia da família ${money(estimate.amount)}${estimate.stale ? " · ⚠ preço de referência com mais de 60 dias" : ""} · Alimento próprio transferido ${Number(item.alimentoProprioQuantidade || 0)} · Manejo ${Number(item.minutosManejo || 0)} min</p></div><strong class="record-value">${money(item.valorVenda || 0)}<small> em vendas</small></strong><div class="record-actions"><button class="button button-secondary small" type="button" data-edit-animal-production="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-animal-production="${escapeHTML(item.id)}">Excluir</button></div></article>`;
  }

  function saveCreation(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id || uid();
    const old = db.criacoes.find((item) => item.id === id);
    const record = auditRecord({ ...(old || {}), ...values, id, quantidadeAnimais: Number(values.quantidadeAnimais) }, old, values.criadoPor);
    if (old) db.criacoes = db.criacoes.map((item) => item.id === id ? record : item);
    else db.criacoes.push(record);
    saveDB();
    editingCreationId = null;
    renderAnimals(selectedAnimalMonth);
    showToast(old ? "Criação atualizada." : "Criação cadastrada.");
  }

  function saveAnimalProduction(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const quantity = Number(values.quantidade || 0);
    const allocations = ["consumoFamilia", "quantidadeVendida", "quantidadeArmazenada", "quantidadePerdida"].reduce((sum, key) => sum + Number(values[key] || 0), 0);
    if (Math.abs(quantity - allocations) > 0.001) {
      showToast("A soma dos destinos da produção deve ser igual à quantidade produzida.", true);
      return;
    }
    const id = form.dataset.id || uid();
    const old = db.producaoAnimal.find((item) => item.id === id);
    const record = auditRecord({
      ...(old || {}),
      ...values,
      id,
      quantidade: quantity,
      consumoFamilia: Number(values.consumoFamilia || 0),
      quantidadeVendida: Number(values.quantidadeVendida || 0),
      valorVenda: Number(values.valorVenda || 0),
      quantidadeArmazenada: Number(values.quantidadeArmazenada || 0),
      quantidadePerdida: Number(values.quantidadePerdida || 0),
      custoExterno: Number(values.custoExterno || 0),
      alimentoProprioQuantidade: Number(values.alimentoProprioQuantidade || 0),
      minutosManejo: Number(values.minutosManejo || 0),
      lancarVendaFinanceiro: values.lancarVendaFinanceiro === "true",
      lancarCustoFinanceiro: values.lancarCustoFinanceiro === "true"
    }, old, values.criadoPor);
    if (record.lancarVendaFinanceiro) {
      record.financeiroVendaId = syncLinkedMovement(record, "producao-animal-venda", {
        data: record.data, tipo: "entrada", categoria: "Venda de Produção",
        valor: record.valorVenda, descricao: `Venda de ${record.produto || "produção animal"}`
      });
    }
    if (record.lancarCustoFinanceiro) {
      record.financeiroCustoId = syncLinkedMovement(record, "producao-animal-custo", {
        data: record.data, tipo: "saida", categoria: "Criação",
        valor: record.custoExterno, descricao: `Ração / manutenção · ${record.produto || "criação"}`
      });
    }
    if (old) db.producaoAnimal = db.producaoAnimal.map((item) => item.id === id ? record : item);
    else db.producaoAnimal.push(record);
    saveDB();
    editingAnimalProductionId = null;
    renderAnimals(selectedAnimalMonth);
    showToast(old ? "Produção atualizada." : "Produção registrada.");
  }

  function deleteCreation(id) {
    if (db.producaoAnimal.some((item) => item.criacaoId === id) || db.atividadesFisicas.some((item) => item.vinculoTipo === "criacao" && item.vinculoId === id)) {
      showToast("Esta criação tem produção ou atividades vinculadas. Altere o status para Encerrada para preservar o histórico.", true);
      return;
    }
    if (!window.confirm("Excluir esta criação?")) return;
    db.criacoes = db.criacoes.filter((item) => item.id !== id);
    saveDB();
    renderAnimals(selectedAnimalMonth);
    showToast("Criação excluída.");
  }

  function deleteAnimalProduction(id) {
    if (!window.confirm("Excluir este registro de produção? Lançamentos financeiros vinculados permanecerão no Financeiro.")) return;
    db.producaoAnimal = db.producaoAnimal.filter((item) => item.id !== id);
    saveDB();
    if (editingAnimalProductionId === id) editingAnimalProductionId = null;
    renderAnimals(selectedAnimalMonth);
    showToast("Registro de produção excluído.");
  }

  function activityLinkOptions(item = {}) {
    const options = ['<option value="">Sem vínculo</option>'];
    db.plantios.forEach((plant) => options.push(`<option value="plantio|${escapeHTML(plant.id)}" ${item.vinculoTipo === "plantio" && item.vinculoId === plant.id ? "selected" : ""}>Plantio · ${escapeHTML(plant.cultura || "Lote")}</option>`));
    db.criacoes.forEach((creation) => options.push(`<option value="criacao|${escapeHTML(creation.id)}" ${item.vinculoTipo === "criacao" && item.vinculoId === creation.id ? "selected" : ""}>Criação · ${escapeHTML(creation.tipoCriacao || "Lote")}</option>`));
    db.construcoes.forEach((building) => {
      const label = building.nome || building.titulo || building.tipo || "Construção";
      options.push(`<option value="construcao|${escapeHTML(building.id)}" ${item.vinculoTipo === "construcao" && item.vinculoId === building.id ? "selected" : ""}>Construção · ${escapeHTML(label)}</option>`);
    });
    return options.join("");
  }

  function activityForm(item = {}) {
    const editing = Boolean(item.id);
    const linkValue = item.vinculoTipo && item.vinculoId ? `${item.vinculoTipo}|${item.vinculoId}` : "";
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar tarefa" : "Registrar tarefa física útil"}</h2><p>Conte apenas os minutos em atividade efetiva, sem pausas.</p></div>${editing ? `<button class="button button-secondary small" id="cancel-activity-edit" type="button">Cancelar</button>` : ""}</div>
      <form id="activity-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="activity-date">Data</label><input id="activity-date" name="data" type="date" required value="${escapeHTML(item.data || today())}"></div>
        <div class="field"><label for="activity-task">Tarefa realizada</label><input id="activity-task" name="tarefa" list="task-suggestions" required maxlength="120" placeholder="Escolha ou descreva a tarefa" value="${escapeHTML(item.tarefa || "")}"><datalist id="task-suggestions">${["Roçada", "Capina", "Preparo do solo", "Plantio/Colheita", "Transporte de materiais", "Manejo das criações", "Construção/Obra", "Limpeza", "Outra"].map((task) => `<option value="${task}"></option>`).join("")}</datalist></div>
        <div class="field"><label for="activity-link">Atividade vinculada <span>(opcional)</span></label><select id="activity-link" name="vinculo">${activityLinkOptions({ ...item, vinculoTipo: item.vinculoTipo, vinculoId: item.vinculoId, linkValue })}</select></div>
        <div class="field"><label for="activity-minutes">Duração efetivamente ativa (min)</label><input id="activity-minutes" name="minutosAtivos" type="number" min="1" max="1440" step="1" required value="${escapeHTML(item.minutosAtivos ?? "")}"></div>
        <div class="field"><label for="activity-intensity">Intensidade</label><select id="activity-intensity" name="intensidade"><option value="leve" ${item.intensidade === "leve" ? "selected" : ""}>Leve · 0× na meta aeróbica</option><option value="moderada" ${!item.intensidade || item.intensidade === "moderada" ? "selected" : ""}>Moderada · 1×</option><option value="vigorosa" ${item.intensidade === "vigorosa" ? "selected" : ""}>Vigorosa · 2×</option></select></div>
        <div class="field"><label class="checkbox-field"><input name="fortalecimento" type="checkbox" value="true" ${item.fortalecimento ? "checked" : ""}> Contou como fortalecimento muscular</label></div>
        <p class="form-note">O fortalecimento é contado como dia separado e não acrescenta minutos aeróbicos. Tarefas lançadas aqui contam uma vez nas horas da chácara.</p>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${editing ? "Salvar tarefa" : "Registrar tarefa"}</button></div>
      </form>
    </section>`;
  }

  function groupActivities(rows) {
    const groups = new Map();
    rows.forEach((item) => {
      const key = normalize(item.tarefa || "Tarefa");
      const group = groups.get(key) || { name: item.tarefa || "Tarefa", equivalent: 0, minutes: 0, entries: 0 };
      group.equivalent += aerobicEquivalent(item);
      group.minutes += activityMinutes(item);
      group.entries += 1;
      groups.set(key, group);
    });
    return Array.from(groups.values()).sort((a, b) => b.equivalent - a.equivalent || b.minutes - a.minutes);
  }

  function renderActivityRow(item) {
    const kind = item.intensidade || "moderada";
    const link = item.vinculoTipo === "plantio"
      ? db.plantios.find((plant) => plant.id === item.vinculoId)?.cultura
      : item.vinculoTipo === "criacao"
        ? db.criacoes.find((creation) => creation.id === item.vinculoId)?.tipoCriacao
        : item.vinculoTipo === "construcao"
          ? db.construcoes.find((building) => building.id === item.vinculoId)?.nome || "Construção"
          : "";
    return `<article class="record-card"><div><h3>${escapeHTML(item.tarefa || "Tarefa")} · ${formatDate(item.data)} ${creatorBadge(item)}</h3><p>${activityMinutes(item)} min ativos · Intensidade ${escapeHTML(kind)} · ${aerobicEquivalent(item)} min equivalentes${item.fortalecimento ? " · Fortalecimento" : ""}${link ? ` · ${escapeHTML(link)}` : ""}</p></div><strong class="record-value">${isWork(item) ? "Chácara" : "Atividade"}</strong><div class="record-actions"><button class="button button-secondary small" type="button" data-edit-activity="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-activity="${escapeHTML(item.id)}">Excluir</button></div></article>`;
  }

  function renderHealth(month = selectedHealthMonth) {
    selectedHealthMonth = month;
    const weekly = trackedHealthRows(db.atividadesFisicas.filter(dateInWeek));
    const monthRows = trackedHealthRows(filteredByMonth(db.atividadesFisicas, month)).slice().sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const listedActivities = filterByCreator(filteredByMonth(db.atividadesFisicas, month).slice(), "activities").sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const workMinutes = workMinutesForCurrentScope(db.atividadesFisicas.filter(dateInWeek));
    const stats = healthStats(weekly);
    const aerobicGoal = Number(db.configuracoes.metaAerobicaSemanal) || 150;
    const strengthGoal = Number(db.configuracoes.metaFortalecimentoSemanal) || 2;
    const progress = aerobicGoal ? Math.min(1, stats.aerobic / aerobicGoal) : 0;
    const weeklyTasks = groupActivities(weekly);
    const monthlyTasks = groupActivities(monthRows);
    const editing = db.atividadesFisicas.find((item) => item.id === editingActivityId) || {};
    const progressMessage = progress >= 1 ? "Meta da semana alcançada. Que bom!" : stats.aerobic > 0 ? "Cada movimento conta. Siga no seu ritmo." : "Uma semana nova, uma oportunidade de se movimentar.";
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">MOVIMENTO COM PROPÓSITO</p><h1>Saúde e Movimento</h1><p class="page-subtitle">Indicadores de saúde individuais de ${escapeHTML(activeUser)}. Registre tarefas úteis e celebre a constância.</p></div><div class="dashboard-controls"><label class="month-control" for="health-month">Histórico do mês <input id="health-month" type="month" value="${escapeHTML(month)}"></label>${workScopeControl("health-work-scope")}</div></div>
      <section class="metric-grid module-summary"><article class="metric-card"><p class="metric-label">Horas de trabalho na semana · ${selectedWorkScope === "couple" ? "casal" : escapeHTML(activeUser)}</p><p class="metric-value">${(workMinutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h</p></article></section>
      <section class="health-overview panel">
        <div class="health-overview-circle">${healthCircleSvg(aerobicGoal ? stats.aerobic / aerobicGoal : 0)}<strong>${Math.round(Math.min(stats.aerobic, aerobicGoal))} <small>/ ${aerobicGoal} min</small></strong></div>
        <div class="health-overview-content"><p class="eyebrow">SEMANA ATUAL · SEM DÍVIDA ACUMULADA</p><h2>${escapeHTML(progressMessage)}</h2><p>${Math.round(Math.min(stats.aerobic, aerobicGoal))} minutos equivalentes · ${Math.round(progress * 100)}% da meta semanal</p><div class="health-stat-row"><span><strong>${stats.moderateMinutes}</strong> min moderados</span><span><strong>${stats.vigorousMinutes}</strong> min vigorosos</span><span><strong>${stats.strengthDays}/${strengthGoal}</strong> dias de fortalecimento</span></div></div>
      </section>
      <div class="health-layout">${activityForm(editing)}
        <div class="health-history">
          <section class="panel"><div class="panel-heading"><div><h2>O que mais contribuiu nesta semana</h2><p>Minutos equivalentes por tarefa</p></div></div>${weeklyTasks.length ? `<div class="mini-list">${weeklyTasks.slice(0, 5).map((task) => `<div class="mini-row"><strong>${escapeHTML(task.name)}</strong><span>${task.equivalent} min eq. <small>(${task.minutes} min ativos)</small></span></div>`).join("")}</div>` : `<p class="empty-note">As tarefas da semana aparecerão aqui.</p>`}</section>
          <section class="panel"><div class="panel-heading"><div><h2>Contribuições do mês</h2><p>Por tipo de tarefa</p></div></div>${monthlyTasks.length ? `<div class="mini-list">${monthlyTasks.slice(0, 6).map((task) => `<div class="mini-row"><strong>${escapeHTML(task.name)}</strong><span>${task.equivalent} min eq. <small>· ${task.entries} registro(s)</small></span></div>`).join("")}</div>` : `<p class="empty-note">Nenhuma tarefa registrada neste mês.</p>`}</section>
        </div>
      </div>
      <div class="section-title"><h2>Histórico de tarefas</h2><div class="section-filter">${creatorFilterMarkup("activities")}</div><p>${listedActivities.length} registro(s) em ${escapeHTML(month)}</p></div>
      <section class="panel"><div class="record-list">${listedActivities.length ? listedActivities.map(renderActivityRow).join("") : `<p class="empty-note">Registre uma tarefa para iniciar seu histórico de movimento.</p>`}</div></section>`;
    $("#activity-form").addEventListener("submit", saveActivity);
    $("#health-month").addEventListener("change", (event) => renderHealth(event.target.value));
    bindCreatorFilters();
    bindWorkScope("health-work-scope", () => renderHealth(selectedHealthMonth));
    $("#cancel-activity-edit")?.addEventListener("click", () => { editingActivityId = null; renderHealth(selectedHealthMonth); });
    $$("[data-edit-activity]").forEach((button) => button.addEventListener("click", () => { editingActivityId = button.dataset.editActivity; renderHealth(selectedHealthMonth); }));
    $$("[data-delete-activity]").forEach((button) => button.addEventListener("click", () => deleteActivity(button.dataset.deleteActivity)));
  }

  function saveActivity(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id || uid();
    const old = db.atividadesFisicas.find((item) => item.id === id);
    const [vinculoTipo, vinculoId] = (values.vinculo || "").split("|");
    const record = auditRecord({
      ...(old || {}),
      id,
      data: values.data,
      tarefa: values.tarefa.trim(),
      tipo: "trabalhoUtil",
      vinculoTipo: vinculoTipo || "",
      vinculoId: vinculoId || "",
      minutosAtivos: Number(values.minutosAtivos),
      intensidade: values.intensidade,
      fortalecimento: values.fortalecimento === "true"
    }, old, values.criadoPor);
    if (old) db.atividadesFisicas = db.atividadesFisicas.map((item) => item.id === id ? record : item);
    else db.atividadesFisicas.push(record);
    saveDB();
    editingActivityId = null;
    renderHealth(selectedHealthMonth);
    showToast(old ? "Tarefa atualizada." : "Tarefa registrada.");
  }

  function deleteActivity(id) {
    if (!window.confirm("Excluir esta tarefa do histórico?")) return;
    db.atividadesFisicas = db.atividadesFisicas.filter((item) => item.id !== id);
    saveDB();
    if (editingActivityId === id) editingActivityId = null;
    renderHealth(selectedHealthMonth);
    showToast("Tarefa excluída.");
  }

  function constructionStageRow(stage = {}) {
    return `<div class="dynamic-row construction-stage-row" data-stage-row>
      <input type="hidden" data-stage-id value="${escapeHTML(stage.id || uid())}">
      <div class="field"><label>Etapa</label><input data-stage-description maxlength="160" placeholder="Ex.: preparar fundação" value="${escapeHTML(stage.descricao || "")}"></div>
      <div class="field"><label>Horas estimadas</label><input data-stage-estimated type="number" min="0" step="0.5" value="${escapeHTML(stage.horasEstimadas ?? 0)}"></div>
      <div class="field"><label>Horas realizadas</label><input data-stage-actual type="number" min="0" step="0.5" value="${escapeHTML(stage.horasRealizadas ?? 0)}"></div>
      <label class="checkbox-field"><input data-stage-done type="checkbox" ${stage.concluida ? "checked" : ""}> Concluída</label>
      <button class="button button-danger small" type="button" data-remove-dynamic-row aria-label="Remover etapa">Remover</button>
    </div>`;
  }

  function constructionMaterialRow(material = {}) {
    return `<div class="dynamic-row construction-material-row" data-material-row>
      <input type="hidden" data-material-id value="${escapeHTML(material.id || uid())}">
      <div class="field"><label>Material / item</label><input data-material-name required maxlength="120" placeholder="Ex.: tubo de irrigação" value="${escapeHTML(material.item || "")}"></div>
      <div class="field"><label>Quantidade</label><input data-material-quantity type="number" min="0" step="0.01" value="${escapeHTML(material.quantidade ?? 1)}"></div>
      <div class="field"><label>Unidade</label><input data-material-unit maxlength="30" placeholder="un, m, kg..." value="${escapeHTML(material.unidade || "")}"></div>
      <div class="field"><label>Custo estimado unitário (R$)</label><input data-material-estimated type="number" min="0" step="0.01" value="${escapeHTML(material.custoEstimadoUnitario ?? 0)}"></div>
      <div class="field"><label>Custo real pago total (R$)</label><input data-material-actual type="number" min="0" step="0.01" value="${escapeHTML(material.custoRealPago ?? 0)}"></div>
      <div class="field"><label>Status</label><select data-material-status><option value="comprar" ${material.status !== "adquirido" ? "selected" : ""}>A comprar</option><option value="adquirido" ${material.status === "adquirido" ? "selected" : ""}>Já adquirido</option></select></div>
      <label class="checkbox-field"><input data-material-finance type="checkbox" ${material.lancarFinanceiro || material.financeiroCustoId ? "checked" : ""}> Lançar / atualizar despesa no Financeiro</label>
      <button class="button button-danger small" type="button" data-remove-dynamic-row aria-label="Remover material">Remover</button>
    </div>`;
  }

  function constructionForm(item = {}) {
    const editing = Boolean(item.id);
    const evaluationEnabled = item.status === "Concluída" || item.revisao === true;
    return `<section class="panel construction-form-panel">
      <div class="panel-heading"><div><h2>${editing ? "Editar projeto" : "Novo projeto"}</h2><p>Planeje com flexibilidade: suspender ou simplificar não é fracasso.</p></div>${editing ? `<button class="button button-secondary small" id="cancel-construction-edit" type="button">Cancelar</button>` : ""}</div>
      <form id="construction-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="construction-name">Nome da construção</label><input id="construction-name" name="nome" required maxlength="120" placeholder="Ex.: Abrigo para ferramentas" value="${escapeHTML(item.nome || "")}"></div>
        <div class="field"><label for="construction-zone">Zona da chácara</label><select id="construction-zone" name="zona">${(db.configuracoes.zonasChacara || ZONES).map((zone) => `<option value="${escapeHTML(zone)}" ${item.zona === zone ? "selected" : ""}>${escapeHTML(zone)}</option>`).join("")}</select></div>
        <div class="field full"><label for="construction-purpose">Objetivo / justificativa</label><textarea id="construction-purpose" name="objetivo" maxlength="800" placeholder="Qual necessidade esta melhoria atende?">${escapeHTML(item.objetivo || "")}</textarea></div>
        <div class="field"><label for="construction-status">Situação</label><select id="construction-status" name="status"><option ${item.status === "Planejada" ? "selected" : ""}>Planejada</option><option ${item.status === "Em andamento" ? "selected" : ""}>Em andamento</option><option ${item.status === "Suspensa" ? "selected" : ""}>Suspensa</option><option ${item.status === "Concluída" ? "selected" : ""}>Concluída</option></select></div>
        <div class="field"><label class="checkbox-field"><input name="revisao" type="checkbox" value="true" ${item.revisao ? "checked" : ""}> Abrir avaliação do projeto (em revisão)</label></div>
        <div class="field"><label for="construction-planned-start">Início previsto</label><input id="construction-planned-start" name="inicioPrevisto" type="date" value="${escapeHTML(item.inicioPrevisto || "")}"></div>
        <div class="field"><label for="construction-actual-start">Início real</label><input id="construction-actual-start" name="inicioReal" type="date" value="${escapeHTML(item.inicioReal || "")}"></div>
        <div class="field"><label for="construction-expected-end">Previsão de conclusão</label><input id="construction-expected-end" name="previsaoConclusao" type="date" value="${escapeHTML(item.previsaoConclusao || "")}"></div>
        <div class="field"><label for="construction-actual-end">Conclusão efetiva</label><input id="construction-actual-end" name="conclusaoEfetiva" type="date" value="${escapeHTML(item.conclusaoEfetiva || "")}"></div>
        <div class="field full"><label for="construction-dependencies">O que fazer antes / alertas para evitar retrabalho</label><textarea id="construction-dependencies" name="dependencias" maxlength="1200" placeholder="Ex.: passar tubulação ou corrigir o solo antes da fundação">${escapeHTML(item.dependencias || "")}</textarea></div>
        <div class="field full"><div class="panel-heading dynamic-heading"><div><h3>Etapas do projeto</h3><p>O progresso físico é calculado pelas etapas concluídas.</p></div><button class="button button-secondary small" type="button" data-add-stage>＋ Etapa</button></div><div class="dynamic-list" id="construction-stages">${(item.etapas || []).map(constructionStageRow).join("") || `<p class="empty-note dynamic-empty-note">Adicione etapas para acompanhar o progresso físico.</p>`}</div></div>
        <div class="field full"><div class="panel-heading dynamic-heading"><div><h3>Materiais necessários</h3><p>Orçado, adquirido e a comprar. Despesas vinculadas não são duplicadas.</p></div><button class="button button-secondary small" type="button" data-add-material>＋ Material</button></div><div class="dynamic-list" id="construction-materials">${(item.materiais || []).map(constructionMaterialRow).join("") || `<p class="empty-note dynamic-empty-note">Adicione os materiais necessários ao projeto.</p>`}</div></div>
        <div class="field full"><fieldset class="evaluation-fieldset" id="construction-evaluation" ${evaluationEnabled ? "" : "disabled"}><legend>Avaliação pós-conclusão</legend><p class="form-note">Pode ser preenchida ao concluir ou ao abrir a revisão. Projetos suspensos continuam sendo aprendizados válidos.</p><div class="form-grid">
          <div class="field"><label for="construction-utility">Utilidade prática</label><textarea id="construction-utility" name="utilidadePratica" maxlength="500">${escapeHTML(item.utilidadePratica || "")}</textarea></div>
          <div class="field"><label for="construction-benefit">Benefícios financeiros estimados (R$)</label><input id="construction-benefit" name="beneficiosFinanceiros" type="number" min="0" step="0.01" value="${escapeHTML(item.beneficiosFinanceiros ?? "")}"></div>
          <div class="field"><label for="construction-maintenance">Necessidades de manutenção futura</label><textarea id="construction-maintenance" name="manutencaoFutura" maxlength="500">${escapeHTML(item.manutencaoFutura || "")}</textarea></div>
          <div class="field"><label for="construction-satisfaction">Satisfação pessoal (1 a 5)</label><select id="construction-satisfaction" name="satisfacao"><option value="">Não informado</option>${[1, 2, 3, 4, 5].map((score) => `<option value="${score}" ${String(item.satisfacao || "") === String(score) ? "selected" : ""}>${score}</option>`).join("")}</select></div>
          <div class="field full"><label for="construction-different">O que faria diferente em outro projeto?</label><textarea id="construction-different" name="fariaDiferente" maxlength="800">${escapeHTML(item.fariaDiferente || "")}</textarea></div>
        </div></fieldset></div>
          ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${editing ? "Salvar projeto" : "Adicionar projeto"}</button></div>
      </form>
    </section>`;
  }

  function constructionStats(item) {
    const stages = Array.isArray(item.etapas) ? item.etapas : [];
    const materials = Array.isArray(item.materiais) ? item.materiais : [];
    const estimated = materials.reduce((sum, material) => sum + Number(material.quantidade || 0) * Number(material.custoEstimadoUnitario || 0), 0);
    const actual = materials.reduce((sum, material) => sum + Number(material.custoRealPago || 0), 0);
    const toBuy = materials.filter((material) => material.status !== "adquirido").reduce((sum, material) => sum + Number(material.quantidade || 0) * Number(material.custoEstimadoUnitario || 0), 0);
    const completed = stages.filter((stage) => stage.concluida).length;
    const estimatedHours = stages.reduce((sum, stage) => sum + Number(stage.horasEstimadas || 0), 0);
    const actualHours = stages.reduce((sum, stage) => sum + Number(stage.horasRealizadas || 0), 0);
    return { progress: stages.length ? Math.round(completed / stages.length * 100) : 0, estimated, actual, toBuy, estimatedHours, actualHours, completed, stageCount: stages.length };
  }

  function renderConstructionCard(item) {
    const stats = constructionStats(item);
    const evaluationActive = item.status === "Concluída" || item.revisao;
    const materials = item.materiais || [];
    return `<article class="panel construction-card">
      <div class="plant-card-heading"><div><span class="badge ${item.status === "Suspensa" ? "planned" : ""}">${escapeHTML(item.status || "Planejada")}</span> ${creatorBadge(item)}<h3>${escapeHTML(item.nome || "Construção")}</h3><p>${escapeHTML(item.zona || "Zona não informada")} · ${escapeHTML(item.objetivo || "Sem justificativa registrada")}</p></div></div>
      <div class="construction-progress"><div class="progress-caption"><span>Progresso físico · ${stats.completed}/${stats.stageCount} etapas</span><strong>${stats.progress}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${stats.progress}%"></div></div></div>
      <div class="plant-stat-grid"><div><small>Orçamento previsto</small><strong>${money(stats.estimated)}</strong></div><div><small>Gasto real</small><strong>${money(stats.actual)}</strong></div><div><small>Saldo a comprar</small><strong>${money(stats.toBuy)}</strong></div><div><small>Orçado vs. realizado</small><strong>${stats.actual > stats.estimated ? `Acima ${money(stats.actual - stats.estimated)}` : `Dentro · ${money(Math.max(0, stats.estimated - stats.actual))} livre`}</strong></div><div><small>Horas previstas</small><strong>${stats.estimatedHours.toLocaleString("pt-BR")} h</strong></div><div><small>Horas realizadas</small><strong>${stats.actualHours.toLocaleString("pt-BR")} h</strong></div></div>
      <p class="plant-hours">${item.inicioPrevisto ? `Início previsto ${formatDate(item.inicioPrevisto)}` : "Início não programado"} · ${item.previsaoConclusao ? `Conclusão prevista ${formatDate(item.previsaoConclusao)}` : "Conclusão sem previsão"}</p>
      ${item.dependencias ? `<p class="construction-dependency"><strong>Antes de iniciar:</strong> ${escapeHTML(item.dependencias)}</p>` : ""}
      ${materials.length ? `<details class="construction-details"><summary>${materials.length} material(is)</summary><div class="mini-list">${materials.map((material) => `<div class="mini-row"><strong>${escapeHTML(material.item || "Material")} · ${escapeHTML(material.quantidade || 0)} ${escapeHTML(material.unidade || "")}</strong><span>${material.status === "adquirido" ? "Já adquirido" : "A comprar"} · ${money(material.custoRealPago || 0)}</span></div>`).join("")}</div></details>` : ""}
      ${evaluationActive ? `<div class="construction-review"><strong>Avaliação ${item.status === "Concluída" ? "pós-conclusão" : "em revisão"}</strong>${item.utilidadePratica ? `<p><b>Utilidade:</b> ${escapeHTML(item.utilidadePratica)}</p>` : ""}${Number(item.beneficiosFinanceiros) ? `<p><b>Benefícios estimados:</b> ${money(item.beneficiosFinanceiros)}</p>` : ""}${item.manutencaoFutura ? `<p><b>Manutenção futura:</b> ${escapeHTML(item.manutencaoFutura)}</p>` : ""}${item.satisfacao ? `<p><b>Satisfação pessoal:</b> ${escapeHTML(item.satisfacao)}/5</p>` : ""}${item.fariaDiferente ? `<p><b>Faria diferente:</b> ${escapeHTML(item.fariaDiferente)}</p>` : ""}</div>` : ""}
      <div class="record-actions"><button class="button button-secondary small" type="button" data-edit-construction="${escapeHTML(item.id)}">Editar</button><button class="button button-danger small" type="button" data-delete-construction="${escapeHTML(item.id)}">Excluir</button></div>
    </article>`;
  }

  function renderConstructions() {
    const editing = db.construcoes.find((item) => item.id === editingConstructionId) || {};
    const constructions = filterByCreator(db.construcoes, "constructions");
    const active = db.construcoes.filter((item) => ["Em andamento", "Planejada"].includes(item.status));
    const totalBudget = db.construcoes.reduce((sum, item) => sum + constructionStats(item).estimated, 0);
    const totalActual = db.construcoes.reduce((sum, item) => sum + constructionStats(item).actual, 0);
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">MELHORIAS COM CALMA E PROPÓSITO</p><h1>Construções</h1><p class="page-subtitle">Acompanhe etapas, materiais e custos. Pausar, simplificar ou retomar faz parte de um planejamento realista.</p></div></div>
      <section class="metric-grid module-summary"><article class="metric-card"><p class="metric-label">Projetos ativos ou planejados</p><p class="metric-value">${active.length}</p></article><article class="metric-card"><p class="metric-label">Orçamento previsto</p><p class="metric-value">${money(totalBudget)}</p></article><article class="metric-card"><p class="metric-label">Gasto real</p><p class="metric-value">${money(totalActual)}</p></article></section>
      ${constructionForm(editing)}
      <div class="section-title"><h2>Projetos da chácara</h2><p>${db.construcoes.length} projeto(s)</p></div>
      <div class="section-filter construction-filter">${creatorFilterMarkup("constructions")}</div>
      <section class="plant-card-grid">${constructions.length ? constructions.map(renderConstructionCard).join("") : `<p class="empty-note">Ainda não há projetos para este filtro. Cadastre uma construção ou melhoria acima.</p>`}</section>`;
    const form = $("#construction-form");
    form.addEventListener("submit", saveConstruction);
    $("#cancel-construction-edit")?.addEventListener("click", () => { editingConstructionId = null; renderConstructions(); });
    form.addEventListener("change", updateConstructionEvaluation);
    bindCreatorFilters();
    $$("[data-add-stage]").forEach((button) => button.addEventListener("click", () => addConstructionRow("stage")));
    $$("[data-add-material]").forEach((button) => button.addEventListener("click", () => addConstructionRow("material")));
    $$("[data-remove-dynamic-row]").forEach((button) => button.addEventListener("click", () => removeConstructionRow(button)));
    $$("[data-edit-construction]").forEach((button) => button.addEventListener("click", () => { editingConstructionId = button.dataset.editConstruction; renderConstructions(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    $$("[data-delete-construction]").forEach((button) => button.addEventListener("click", () => deleteConstruction(button.dataset.deleteConstruction)));
  }

  function addConstructionRow(type) {
    const container = type === "stage" ? $("#construction-stages") : $("#construction-materials");
    container.querySelector(".dynamic-empty-note")?.remove();
    container.insertAdjacentHTML("beforeend", type === "stage" ? constructionStageRow() : constructionMaterialRow());
    const button = container.lastElementChild.querySelector("[data-remove-dynamic-row]");
    button.addEventListener("click", () => removeConstructionRow(button));
  }

  function removeConstructionRow(button) {
    const row = button.closest("[data-stage-row], [data-material-row]");
    const container = row.parentElement;
    row.remove();
    if (!container.children.length) {
      container.innerHTML = `<p class="empty-note dynamic-empty-note">${container.id === "construction-stages" ? "Adicione etapas para acompanhar o progresso físico." : "Adicione os materiais necessários ao projeto."}</p>`;
    }
  }

  function updateConstructionEvaluation() {
    const form = $("#construction-form");
    const status = form.elements.status.value;
    $("#construction-evaluation").disabled = status !== "Concluída" && form.elements.revisao.checked !== true;
  }

  function readConstructionStages(form) {
    return $$("[data-stage-row]", form).map((row) => ({
      id: row.querySelector("[data-stage-id]").value || uid(),
      descricao: row.querySelector("[data-stage-description]").value.trim(),
      horasEstimadas: Number(row.querySelector("[data-stage-estimated]").value || 0),
      horasRealizadas: Number(row.querySelector("[data-stage-actual]").value || 0),
      concluida: row.querySelector("[data-stage-done]").checked
    })).filter((stage) => stage.descricao);
  }

  function readConstructionMaterials(form) {
    return $$("[data-material-row]", form).map((row) => ({
      id: row.querySelector("[data-material-id]").value || uid(),
      item: row.querySelector("[data-material-name]").value.trim(),
      quantidade: Number(row.querySelector("[data-material-quantity]").value || 0),
      unidade: row.querySelector("[data-material-unit]").value.trim(),
      custoEstimadoUnitario: Number(row.querySelector("[data-material-estimated]").value || 0),
      custoRealPago: Number(row.querySelector("[data-material-actual]").value || 0),
      status: row.querySelector("[data-material-status]").value,
      lancarFinanceiro: row.querySelector("[data-material-finance]").checked
    })).filter((material) => material.item);
  }

  function saveConstruction(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id || uid();
    const old = db.construcoes.find((item) => item.id === id);
    const oldMaterials = old?.materiais || [];
    const stages = readConstructionStages(form).map((stage) => ({
      ...(old?.etapas || []).find((entry) => entry.id === stage.id),
      ...stage
    }));
    const materials = readConstructionMaterials(form).map((material) => ({
      ...(oldMaterials.find((entry) => entry.id === material.id) || {}),
      ...material
    }));
    const record = auditRecord({
      ...(old || {}), ...values, id, etapas: stages, materiais: materials,
      revisao: values.revisao === "true"
    }, old, values.criadoPor);
    if (record.status === "Concluída" && !record.conclusaoEfetiva) record.conclusaoEfetiva = today();
    if (record.status !== "Concluída" && !record.revisao) {
      ["utilidadePratica", "beneficiosFinanceiros", "manutencaoFutura", "satisfacao", "fariaDiferente"].forEach((key) => { delete record[key]; });
      if (old) ["utilidadePratica", "beneficiosFinanceiros", "manutencaoFutura", "satisfacao", "fariaDiferente"].forEach((key) => { record[key] = old[key]; });
    } else {
      record.beneficiosFinanceiros = Number(values.beneficiosFinanceiros || 0);
      record.satisfacao = values.satisfacao ? Number(values.satisfacao) : "";
    }
    const nextMaterialIds = new Set(materials.map((material) => material.id));
    oldMaterials.filter((material) => material.financeiroCustoId && !nextMaterialIds.has(material.id)).forEach((material) => {
      db.movimentacoes = db.movimentacoes.map((movement) => movement.id === material.financeiroCustoId
        ? auditRecord({ ...movement, vinculoTipo: undefined, vinculoId: undefined }, movement, creatorOf(movement))
        : movement);
    });
    materials.forEach((material) => {
      const previous = oldMaterials.find((entry) => entry.id === material.id);
      if (!material.lancarFinanceiro && !previous?.financeiroCustoId) return;
      const linkedId = syncLinkedMovement({ ...material, financeiroCustoId: previous?.financeiroCustoId }, "construcao-material", {
        data: record.inicioReal || record.inicioPrevisto || today(),
        tipo: "saida", origem: "chacara", categoria: "Construção",
        valor: material.lancarFinanceiro && material.status === "adquirido" ? material.custoRealPago : 0,
        zona: record.zona,
        descricao: `Material · ${material.item} · ${record.nome}`
      });
      material.financeiroCustoId = linkedId;
    });
    if (old) db.construcoes = db.construcoes.map((item) => item.id === id ? record : item);
    else db.construcoes.push(record);
    saveDB();
    editingConstructionId = null;
    renderConstructions();
    showToast(old ? "Projeto atualizado." : "Projeto cadastrado.");
  }

  function deleteConstruction(id) {
    const construction = db.construcoes.find((item) => item.id === id);
    if (!construction) return;
    if (db.atividadesFisicas.some((item) => item.vinculoTipo === "construcao" && item.vinculoId === id)) {
      showToast("Este projeto tem atividades vinculadas. Mantenha-o no histórico ou remova os vínculos primeiro.", true);
      return;
    }
    if (!window.confirm("Excluir este projeto? Despesas já lançadas permanecerão no Financeiro.")) return;
    const materialIds = new Set((construction.materiais || []).map((material) => material.id));
    db.movimentacoes = db.movimentacoes.map((movement) => materialIds.has(movement.vinculoId)
      ? auditRecord({ ...movement, vinculoTipo: undefined, vinculoId: undefined }, movement, creatorOf(movement))
      : movement);
    db.construcoes = db.construcoes.filter((item) => item.id !== id);
    saveDB();
    renderConstructions();
    showToast("Projeto removido.");
  }

  function plannedActivities() {
    if (!Array.isArray(db.configuracoes.atividadesPlanejadas)) db.configuracoes.atividadesPlanejadas = [];
    return db.configuracoes.atividadesPlanejadas;
  }

  function planningActivityForm(item = {}) {
    return `<section class="panel">
      <div class="panel-heading"><div><h2>${item.id ? "Editar marco planejado" : "Adicionar marco ou atividade"}</h2><p>Estimativas são um guia flexível, não uma cobrança.</p></div>${item.id ? `<button class="button button-secondary small" id="cancel-plan-edit" type="button">Cancelar</button>` : ""}</div>
      <form id="planning-form" class="form-grid" data-id="${escapeHTML(item.id || "")}">
        <div class="field"><label for="planned-date">Mês planejado</label><input id="planned-date" name="mes" type="month" required value="${escapeHTML(item.mes || `${selectedPlanningYear}-${String(new Date().getMonth() + 1).padStart(2, "0")}`)}"></div>
        <div class="field"><label for="planned-title">Marco / atividade</label><input id="planned-title" name="titulo" required maxlength="120" placeholder="Ex.: preparar canteiros para as águas" value="${escapeHTML(item.titulo || "")}"></div>
        <div class="field"><label for="planned-hours">Horas estimadas por semana</label><input id="planned-hours" name="horasSemana" type="number" min="0" step="0.5" value="${escapeHTML(item.horasSemana ?? 0)}"></div>
        <div class="field"><label for="planned-cost">Custo previsto (R$)</label><input id="planned-cost" name="custoPrevisto" type="number" min="0" step="0.01" value="${escapeHTML(item.custoPrevisto ?? 0)}"></div>
        <div class="field full"><label for="planned-description">Observações / detalhes</label><textarea id="planned-description" name="descricao" maxlength="500" placeholder="O que seria útil lembrar?">${escapeHTML(item.descricao || "")}</textarea></div>
        ${creatorField(item)}
        <div class="form-actions"><button class="button button-primary" type="submit">${item.id ? "Salvar marco" : "Adicionar ao calendário"}</button></div>
      </form>
    </section>`;
  }

  function monthRange(year, month) {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);
    const key = `${year}-${String(month).padStart(2, "0")}`;
    return { start, end, key };
  }

  function constructionHoursInMonth(project, year, month) {
    if (["Concluída", "Suspensa"].includes(project.status)) return 0;
    const startValue = project.inicioReal || project.inicioPrevisto;
    if (!startValue) return 0;
    const start = localDate(startValue);
    const finish = localDate(project.previsaoConclusao) || start;
    if (!start || !finish) return 0;
    const firstMonth = start.getFullYear() * 12 + start.getMonth();
    const lastMonth = Math.max(firstMonth, finish.getFullYear() * 12 + finish.getMonth());
    const currentMonth = year * 12 + month - 1;
    if (currentMonth < firstMonth || currentMonth > lastMonth) return 0;
    const remaining = (project.etapas || []).reduce((sum, stage) =>
      sum + (stage.concluida ? 0 : Math.max(0, Number(stage.horasEstimadas || 0) - Number(stage.horasRealizadas || 0))), 0);
    return remaining / (lastMonth - firstMonth + 1);
  }

  function annualMonthEvents(year, month) {
    const { start, end, key } = monthRange(year, month);
    const events = [];
    db.plantios.forEach((plant) => {
      if (String(plant.dataPlantio || "").slice(0, 7) === key) events.push({ type: "Plantio", title: plant.cultura || "Novo plantio", detail: `${plant.zona || "Zona não informada"} · plantio previsto/real`, date: plant.dataPlantio });
      if (String(plant.previsaoColheita || "").slice(0, 7) === key) events.push({ type: "Colheita", title: `Colheita prevista · ${plant.cultura || "plantio"}`, detail: `${plant.zona || "Zona não informada"} · previsão`, date: plant.previsaoColheita });
    });
    db.construcoes.forEach((project) => {
      if (["Concluída", "Suspensa"].includes(project.status)) return;
      const startDate = project.inicioReal || project.inicioPrevisto;
      if (String(startDate || "").slice(0, 7) === key) events.push({ type: "Construção", title: `Início · ${project.nome}`, detail: `${project.zona || "Zona"} · ${project.status}`, date: startDate });
      if (String(project.previsaoConclusao || "").slice(0, 7) === key && String(startDate || "").slice(0, 7) !== key) events.push({ type: "Construção", title: `Conclusão prevista · ${project.nome}`, detail: `${project.zona || "Zona"} · ${project.status}`, date: project.previsaoConclusao });
    });
    db.criacoes.filter((creation) => !["Encerrada", "Suspensa"].includes(creation.status)).forEach((creation) => {
      const began = localDate(creation.dataInicio);
      if (!began || began > end) return;
      events.push({ type: "Manejo", title: `Manutenção · ${creation.tipoCriacao || "Criação"}`, detail: `${creation.quantidadeAnimais || 0} animais · ${creation.zona || "Zona"}` });
    });
    plannedActivities().filter((item) => item.mes === key).forEach((item) => {
      events.push({ type: "Planejado", title: item.titulo, detail: item.descricao || "Marco pessoal", hours: Number(item.horasSemana || 0) * 4, weeklyHours: Number(item.horasSemana || 0), cost: Number(item.custoPrevisto || 0), id: item.id });
    });
    const constructionHours = db.construcoes.reduce((sum, project) => sum + constructionHoursInMonth(project, year, month), 0);
    const plannedHours = events.reduce((sum, item) => sum + Number(item.hours || 0), 0);
    return { events: events.sort((a, b) => String(a.date || "").localeCompare(String(b.date || ""))), hours: plannedHours + constructionHours, constructionHours, start, end, key };
  }

  function rollingMonthsEnding(monthKey, count) {
    const [year, month] = monthKey.split("-").map(Number);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(year, month - 1 - (count - 1 - index), 1);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    });
  }

  function planningProjection(scenario) {
    const months = rollingMonthsEnding(monthNow(), 12);
    const marketSpend = months.reduce((sum, month) => sum + filteredByMonth(db.movimentacoes, month)
      .filter((item) => item.situacao === "realizada" && item.tipo === "saida" && item.origem === "familia" && item.categoria === "Alimentação/Mercado")
      .reduce((subtotal, item) => subtotal + Number(item.valor || 0), 0), 0);
    const familyIncome = months.reduce((sum, month) => sum + filteredByMonth(db.movimentacoes, month)
      .filter((item) => item.situacao === "realizada" && item.tipo === "entrada" && item.origem === "familia")
      .reduce((subtotal, item) => subtotal + Number(item.valor || 0), 0), 0);
    const annualObservedSavings = months.reduce((sum, month) => sum + estimatedFoodSavings(month), 0);
    const factor = { conservador: 0.75, esperado: 1, favoravel: 1.2 }[scenario] || 1;
    const annualMarket = marketSpend;
    const annualIncome = familyIncome;
    const savings = annualObservedSavings * factor;
    return {
      savings,
      annualMarket,
      annualIncome,
      averageMarket: annualMarket / 12,
      averageIncome: annualIncome / 12,
      coverage: annualMarket > 0 ? Math.min(100, savings / annualMarket * 100) : 0,
      incomeShare: annualIncome > 0 ? Math.min(100, savings / annualIncome * 100) : 0,
      observedSavings: annualObservedSavings
    };
  }

  function renderPlanning(year = selectedPlanningYear) {
    selectedPlanningYear = Number(year) || new Date().getFullYear();
    const editingPlan = plannedActivities().find((item) => item.id === editingPlanId) || {};
    const capacity = (Number(db.configuracoes.metaHorasSemanais) || 6) * 4;
    const projection = planningProjection(selectedPlanningScenario);
    const scenarioLabels = { conservador: "Conservador · 75%", esperado: "Esperado · 100%", favoravel: "Favorável · 120%" };
    const months = Array.from({ length: 12 }, (_, index) => index + 1);
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">UM ANO DE CADA VEZ</p><h1>Planejamento Anual</h1><p class="page-subtitle">Distribua objetivos no tempo com espaço para ajustar, pausar e mudar de ideia.</p></div><label class="month-control" for="planning-year">Ano <input id="planning-year" type="number" min="2000" max="2100" value="${selectedPlanningYear}"></label></div>
      <div class="planning-projection panel"><div class="panel-heading"><div><h2>Simulador de autossuficiência alimentar</h2><p>Projeção baseada nos últimos 12 meses registrados; a economia estimada não é receita financeira.</p></div><label class="field scenario-control"><span>Cenário</span><select id="planning-scenario">${Object.entries(scenarioLabels).map(([key, label]) => `<option value="${key}" ${selectedPlanningScenario === key ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>
        <section class="metric-grid module-summary"><article class="metric-card"><p class="metric-label">Economia anual projetada</p><p class="metric-value positive">${money(projection.savings)}</p></article><article class="metric-card"><p class="metric-label">Gasto familiar médio com mercado</p><p class="metric-value">${money(projection.averageMarket)}<small> / mês</small></p><p class="metric-hint">${money(projection.annualMarket)} nos últimos 12 meses</p></article><article class="metric-card"><p class="metric-label">Renda familiar média registrada</p><p class="metric-value">${money(projection.averageIncome)}<small> / mês</small></p></article><article class="metric-card"><p class="metric-label">Orçamento alimentar coberto</p><p class="metric-value">${projection.coverage.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</p><p class="metric-hint">${projection.incomeShare.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da renda anual registrada</p></article></section>
        <p class="form-note">Estimativa observada: ${money(projection.observedSavings)} em consumo próprio nos últimos 12 meses. Sem registros de produção familiar, a projeção começa em zero.</p>
      </div>
      <div class="section-title"><h2>Calendário de ${selectedPlanningYear}</h2><p>Plantios, colheitas, construções, manejo e marcos planejados</p></div>
      <section class="annual-calendar">${months.map((month) => {
        const data = annualMonthEvents(selectedPlanningYear, month);
        const label = new Date(selectedPlanningYear, month - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
        const overloaded = data.hours > capacity;
        const eventsHtml = data.events.length ? data.events.map((item) => `<article class="calendar-event"><span class="badge">${escapeHTML(item.type)}</span><strong>${escapeHTML(item.title || "")}</strong>${item.date ? `<small>${formatDate(item.date)}</small>` : ""}${item.detail ? `<p>${escapeHTML(item.detail)}</p>` : ""}${item.weeklyHours ? `<small>${item.weeklyHours.toLocaleString("pt-BR")} h/semana · ${money(item.cost || 0)}</small>` : ""}${item.id ? `<button class="text-button" type="button" data-edit-plan="${escapeHTML(item.id)}">Editar</button><button class="text-button" type="button" data-delete-plan="${escapeHTML(item.id)}">Excluir</button>` : ""}</article>`).join("") : `<p class="empty-note">Nenhum marco previsto.</p>`;
        return `<article class="panel month-card"><div class="month-card-heading"><h3>${escapeHTML(label)}</h3><span>${data.hours.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} / ${capacity} h estimadas</span></div>${overloaded ? `<div class="workload-warning"><strong>Este mês parece cheio — tudo bem ajustar.</strong><p>Talvez ajude: 1. Simplificar · 2. Dividir em etapas · 3. Adiar · 4. Reduzir a escala · 5. Cancelar o que deixou de ser necessário.</p></div>` : ""}<div class="calendar-events">${eventsHtml}</div></article>`;
      }).join("")}</section>
      <div class="section-title"><h2>Marcos e atividades planejadas</h2></div>
      <div class="module-layout">${planningActivityForm(editingPlan)}<section class="panel"><div class="panel-heading"><div><h2>Como estimamos a carga mensal</h2><p>Capacidade sustentável configurada: ${capacity} h/mês (${Number(db.configuracoes.metaHorasSemanais) || 6} h/semana).</p></div></div><p class="empty-note">A carga considera horas semanais dos marcos planejados multiplicadas por 4, mais as horas restantes das etapas de construção distribuídas entre as datas do projeto. Manejo recorrente e ciclos agrícolas aparecem no calendário sem presumir horas não registradas.</p></section></div>`;
    $("#planning-year").addEventListener("change", (event) => renderPlanning(event.target.value));
    $("#planning-scenario").addEventListener("change", (event) => { selectedPlanningScenario = event.target.value; renderPlanning(selectedPlanningYear); });
    $("#planning-form").addEventListener("submit", savePlannedActivity);
    $("#cancel-plan-edit")?.addEventListener("click", () => { editingPlanId = null; renderPlanning(selectedPlanningYear); });
    $$("[data-edit-plan]").forEach((button) => button.addEventListener("click", () => { editingPlanId = button.dataset.editPlan; renderPlanning(selectedPlanningYear); window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); }));
    $$("[data-delete-plan]").forEach((button) => button.addEventListener("click", () => deletePlannedActivity(button.dataset.deletePlan)));
  }

  function savePlannedActivity(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id || uid();
    const activities = plannedActivities();
    const old = activities.find((item) => item.id === id);
    const record = auditRecord({ ...(old || {}), ...values, id, horasSemana: Number(values.horasSemana || 0), custoPrevisto: Number(values.custoPrevisto || 0) }, old, values.criadoPor);
    db.configuracoes.atividadesPlanejadas = old ? activities.map((item) => item.id === id ? record : item) : [...activities, record];
    saveDB();
    editingPlanId = null;
    const year = Number(record.mes.slice(0, 4));
    renderPlanning(year);
    showToast(old ? "Marco planejado atualizado." : "Marco adicionado ao calendário.");
  }

  function deletePlannedActivity(id) {
    if (!window.confirm("Remover este marco do calendário?")) return;
    db.configuracoes.atividadesPlanejadas = plannedActivities().filter((item) => item.id !== id);
    saveDB();
    renderPlanning(selectedPlanningYear);
    showToast("Marco removido do planejamento.");
  }

  function closureSnapshot(month, reflections = {}, existing = {}) {
    const finance = Object.fromEntries(monthMetrics(month).map(([label, amount]) => [label, amount]));
    const crops = filteredByMonth(db.colheitas, month);
    const animal = filteredByMonth(db.producaoAnimal, month);
    const activities = filteredByMonth(db.atividadesFisicas, month);
    const workHours = activities.filter(isWork).reduce((sum, item) => sum + activityMinutes(item), 0) / 60;
    const health = healthStats(trackedHealthRows(activities));
    const groupProduction = (rows, getName) => {
      const totals = new Map();
      rows.forEach((item) => {
        const name = getName(item) || "Produção";
        const unit = item.unidade || "unidade";
        const key = `${normalize(name)}|${normalizedUnit(unit)}`;
        const total = totals.get(key) || { name, unit, quantity: 0 };
        total.quantity += Number(item.quantidade || 0);
        totals.set(key, total);
      });
      return Array.from(totals.values());
    };
    return {
      ...existing,
      id: existing.id || `fechamento-${month}`,
      mes: month,
      receitasFamilia: finance["Receitas da Família"] || 0,
      despesasFamilia: finance["Despesas da Família"] || 0,
      gastosMercado: finance["Gastos com Mercado"] || 0,
      despesasChacara: finance["Despesas da Chácara"] || 0,
      receitasVendas: finance["Receitas de Vendas"] || 0,
      saldoFinanceiro: finance["Saldo Financeiro Real"] || 0,
      economiaAlimentosProprios: estimatedFoodSavings(month),
      producaoAgricola: groupProduction(crops, (record) => harvestPlant(record)?.cultura || record.cultura || "Colheita"),
      producaoAnimal: groupProduction(animal, (record) => record.produto || "Produção"),
      avancosConstrucoes: db.construcoes.map((project) => ({ id: project.id, nome: project.nome || "Construção", status: project.status || "Planejada", ...constructionStats(project) })),
      horasTrabalhadas: selectedWorkScope === "couple" ? workHours : activities.filter((item) => isWork(item) && creatorOf(item) === activeUser).reduce((sum, item) => sum + activityMinutes(item), 0) / 60,
      horasTrabalhadasEscopo: selectedWorkScope,
      saude: { minutosModerados: health.moderateMinutes, minutosVigorosos: health.vigorousMinutes, fortalecimentoDias: health.strengthDays },
      reflexoes: { ...(existing.reflexoes || {}), ...reflections },
      updatedAt: existing.updatedAt || new Date().toISOString()
    };
  }

  const REFLECTION_QUESTIONS = [
    ["funcionouBem", "O que funcionou bem?"],
    ["tempoEsperado", "O que consumiu mais tempo que o esperado?"],
    ["beneficioFamilia", "O que trouxe mais benefício à família?"],
    ["simplificar", "O que pode ser simplificado?"],
    ["equilibrio", "Como foi o equilíbrio entre trabalho, saúde, descanso e família?"]
  ];

  function closureReport(snapshot) {
    const production = (rows) => rows?.length
      ? `<ul>${rows.map((item) => `<li>${escapeHTML(item.name)}: ${Number(item.quantity).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${escapeHTML(item.unit)}</li>`).join("")}</ul>`
      : "<p>Sem produção registrada.</p>";
    return `<section class="panel printable-close" id="printable-close">
      <div class="closure-report-heading"><p class="eyebrow">RETRATO CONSOLIDADO</p><h2>Fechamento de ${escapeHTML(snapshot.mes)} ${creatorBadge(snapshot)}</h2><p>Gerado em ${formatDate(String(snapshot.updatedAt || "").slice(0, 10))} · Economia familiar estimada é separada do saldo financeiro.</p></div>
      <div class="closure-report-grid">
        <div><h3>Financeiro</h3><p>Receitas da família: <strong>${money(snapshot.receitasFamilia)}</strong></p><p>Despesas da família: <strong>${money(snapshot.despesasFamilia)}</strong></p><p>Gastos com mercado: <strong>${money(snapshot.gastosMercado)}</strong></p><p>Despesas da chácara: <strong>${money(snapshot.despesasChacara)}</strong></p><p>Receitas de vendas: <strong>${money(snapshot.receitasVendas)}</strong></p><p>Saldo financeiro: <strong>${money(snapshot.saldoFinanceiro)}</strong></p><p>Economia estimada com alimentos próprios: <strong>${money(snapshot.economiaAlimentosProprios)}</strong></p></div>
        <div><h3>Produção agrícola</h3>${production(snapshot.producaoAgricola)}<h3>Produção animal</h3>${production(snapshot.producaoAnimal)}</div>
        <div><h3>Construções</h3>${snapshot.avancosConstrucoes?.length ? `<ul>${snapshot.avancosConstrucoes.map((item) => `<li>${escapeHTML(item.nome)} · ${escapeHTML(item.status)} · ${item.progress}% · ${money(item.actual)} / ${money(item.estimated)}</li>`).join("")}</ul>` : "<p>Sem projetos registrados.</p>"}</div>
        <div><h3>Trabalho e saúde</h3><p>Horas trabalhadas registradas: <strong>${Number(snapshot.horasTrabalhadas || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h</strong></p><p>Minutos moderados: <strong>${snapshot.saude?.minutosModerados || 0}</strong></p><p>Minutos vigorosos: <strong>${snapshot.saude?.minutosVigorosos || 0}</strong></p><p>Dias de fortalecimento: <strong>${snapshot.saude?.fortalecimentoDias || 0}</strong></p></div>
      </div>
      <div class="closure-reflections"><h3>Reflexões do mês</h3>${REFLECTION_QUESTIONS.map(([key, question]) => `<p><strong>${escapeHTML(question)}</strong><br>${escapeHTML(snapshot.reflexoes?.[key] || "—")}</p>`).join("")}</div>
    </section>`;
  }

  function renderClosing() {
    const month = $("#closing-month")?.value || selectedClosingMonth;
    selectedClosingMonth = month;
    const existing = db.fechamentosMensais.find((item) => item.mes === month);
    const snapshot = existing || closureSnapshot(month);
    const savedClosings = db.fechamentosMensais.slice().sort((a, b) => String(b.mes || "").localeCompare(String(a.mes || "")));
    $("#main-content").innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">REFERÊNCIAS E REVISÃO</p><h1>Economia e Preços</h1><p class="page-subtitle">Consulte preços locais ou guarde um retrato mensal consolidado da chácara e da família.</p></div></div>
      ${economyNavigation()}
      <div class="section-title"><h2>Fechamento mensal</h2><p>Gere e salve os indicadores de qualquer mês.</p></div>
      <section class="panel closing-controls"><form id="closing-form" class="form-grid">
        <div class="field"><label for="closing-month">Mês a consolidar</label><input id="closing-month" name="mes" type="month" required value="${escapeHTML(month)}"></div>
        ${REFLECTION_QUESTIONS.map(([key, question]) => `<div class="field"><label for="reflection-${key}">${escapeHTML(question)} <span>(opcional)</span></label><textarea id="reflection-${key}" name="${key}" maxlength="800">${escapeHTML(existing?.reflexoes?.[key] || "")}</textarea></div>`).join("")}
        ${creatorField(existing || {})}
        <div class="form-actions"><button class="button button-primary" type="submit">${existing ? "Atualizar fechamento" : "Gerar e salvar fechamento"}</button>${existing ? `<button class="button button-secondary" type="button" id="print-closing">Imprimir / Salvar PDF</button>` : ""}</div>
      </form></section>
      ${closureReport(snapshot)}
      <div class="section-title"><h2>Fechamentos salvos</h2><p>${savedClosings.length} mês(es)</p></div>
      <div class="section-filter">${creatorFilterMarkup("closings")}</div>
      <section class="panel"><div class="record-list">${filterByCreator(savedClosings, "closings").length ? filterByCreator(savedClosings, "closings").map((item) => `<article class="record-card"><div><h3>${escapeHTML(item.mes || "Mês")} ${creatorBadge(item)}</h3><p>Saldo financeiro ${money(item.saldoFinanceiro || 0)} · Economia de alimentos ${money(item.economiaAlimentosProprios || 0)}</p></div><button class="button button-secondary small" type="button" data-view-closing="${escapeHTML(item.mes)}">Abrir</button></article>`).join("") : `<p class="empty-note">Nenhum fechamento corresponde a este filtro.</p>`}</div></section>`;
    bindEconomyNavigation();
    bindCreatorFilters();
    $("#closing-month").addEventListener("change", (event) => { selectedClosingMonth = event.target.value; renderClosing(); });
    $("#closing-form").addEventListener("submit", saveMonthlyClosure);
    $("#print-closing")?.addEventListener("click", () => window.print());
    $$("[data-view-closing]").forEach((button) => button.addEventListener("click", () => { selectedClosingMonth = button.dataset.viewClosing; renderClosing(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
  }

  function saveMonthlyClosure(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const month = values.mes;
    const reflections = Object.fromEntries(REFLECTION_QUESTIONS.map(([key]) => [key, values[key] || ""]));
    const existing = db.fechamentosMensais.find((item) => item.mes === month);
    const snapshot = auditRecord(closureSnapshot(month, reflections, existing || {}), existing, values.criadoPor);
    if (existing) db.fechamentosMensais = db.fechamentosMensais.map((item) => item.mes === month ? snapshot : item);
    else db.fechamentosMensais.push(snapshot);
    selectedClosingMonth = month;
    saveDB();
    renderClosing();
    showToast(existing ? "Fechamento mensal atualizado." : "Fechamento mensal salvo.");
  }

  function render() {
    const route = location.hash.replace(/^#\/?/, "") || "inicio";
    activeRoute = ROUTES.includes(route) ? route : "inicio";
    $$(".nav a").forEach((link) => {
      const active = link.dataset.route === activeRoute;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (activeRoute === "inicio") renderDashboard();
    else if (activeRoute === "construcoes") renderConstructions();
    else if (activeRoute === "plantios") renderPlantings();
    else if (activeRoute === "criacao") renderAnimals();
    else if (activeRoute === "saude") renderHealth();
    else if (activeRoute === "financeiro") renderFinance();
    else if (activeRoute === "precos") renderPrices();
    else if (activeRoute === "planejamento") renderPlanning(selectedPlanningYear);
    else renderDashboard();
    updateBackupWarning();
    closeMenu();
  }

  function quickMovementFields() {
    $("#quick-fields").innerHTML = `
      <div class="field"><label for="quick-date">Data</label><input id="quick-date" name="data" type="date" required value="${today()}"></div>
      <div class="field"><label for="quick-type">Tipo</label><select id="quick-type" name="tipo"><option value="saida">Saída</option><option value="entrada">Entrada</option></select></div>
      <div class="field"><label for="quick-origin">Origem</label><select id="quick-origin" name="origem"><option value="familia">Família</option><option value="chacara">Chácara</option></select></div>
      <div class="field"><label for="quick-category">Categoria</label><select id="quick-category" name="categoria">${CATEGORIES.map((category) => `<option>${escapeHTML(category)}</option>`).join("")}</select></div>
      <div class="field"><label for="quick-value">Valor (R$)</label><input id="quick-value" name="valor" type="number" min="0.01" step="0.01" required placeholder="0,00"></div>
      <div class="field"><label for="quick-status">Situação</label><select id="quick-status" name="situacao"><option value="realizada">Realizada</option><option value="prevista">Prevista</option></select></div>
      ${paymentFields("quick")}
      <div class="field full"><label for="quick-description">Descrição</label><input id="quick-description" name="descricao" maxlength="160" placeholder="O que aconteceu?"></div>`;
    bindPaymentFields("quick-type", "quick");
  }

  function quickActivityFields() {
    $("#quick-fields").innerHTML = `
      <div class="field full"><label for="quick-task">Tarefa ou atividade</label><input id="quick-task" name="tarefa" required maxlength="120" placeholder="Ex.: caminhada, capina, carregar lenha"></div>
      <div class="field"><label for="quick-activity-date">Data</label><input id="quick-activity-date" name="data" type="date" required value="${today()}"></div>
      <div class="field"><label for="quick-activity-kind">Tipo</label><select id="quick-activity-kind" name="tipo"><option value="atividadeFisica">Atividade física</option><option value="trabalhoUtil">Trabalho útil</option></select></div>
      <div class="field"><label for="quick-minutes">Duração ativa (min)</label><input id="quick-minutes" name="minutosAtivos" type="number" min="1" max="1440" step="1" required placeholder="30"></div>
      <div class="field"><label for="quick-intensity">Intensidade</label><select id="quick-intensity" name="intensidade"><option value="leve">Leve</option><option value="moderada" selected>Moderada</option><option value="vigorosa">Vigorosa</option></select></div>
      <div class="field full"><label class="checkbox-field"><input name="fortalecimento" type="checkbox" value="true"> Também conta como fortalecimento</label></div>`;
  }

  function quickProductionLinkOptions(kind) {
    if (kind === "animal") {
      return db.criacoes.map((creation) => `<option value="criacao|${escapeHTML(creation.id)}">Criação · ${escapeHTML(creation.tipoCriacao || "Lote")}</option>`).join("") || '<option value="" disabled>Nenhuma criação cadastrada</option>';
    }
    return db.plantios.map((plant) => `<option value="plantio|${escapeHTML(plant.id)}">Plantio · ${escapeHTML(plant.cultura || "Lote")}</option>`).join("") || '<option value="" disabled>Nenhum plantio cadastrado</option>';
  }

  function quickHarvestFields() {
    return `<div class="field"><label for="quick-production-date">Data</label><input id="quick-production-date" name="data" type="date" required value="${today()}"></div>
      <div class="field"><label for="quick-production-type">Tipo</label><select id="quick-production-type" name="tipoRegistro"><option value="colheita">Colheita</option><option value="animal">Coleta de ovos / produção animal</option></select></div>
      <div class="field full"><label for="quick-production-link">Plantio ou criação</label><select id="quick-production-link" name="vinculo" required>${quickProductionLinkOptions("colheita")}</select></div>
      <div class="field" id="quick-product-field" hidden><label for="quick-production-product">Produto animal</label><input id="quick-production-product" name="produto" maxlength="100" placeholder="Ovos" value="Ovos"></div>
      <div class="field"><label for="quick-production-quantity">Quantidade total</label><input id="quick-production-quantity" name="quantidade" type="number" min="0.01" step="0.01" required></div>
      <div class="field"><label for="quick-production-unit">Unidade</label><select id="quick-production-unit" name="unidade">${["kg", "unidade", "espiga", "dúzia", "maço"].map((unit) => `<option ${unit === "dúzia" ? "selected" : ""}>${unit}</option>`).join("")}</select></div>
      <div class="field"><label for="quick-production-family">Consumo da família</label><input id="quick-production-family" name="consumoFamilia" type="number" min="0" step="0.01" value="0"></div>
      <div class="field"><label for="quick-production-sold">Quantidade vendida</label><input id="quick-production-sold" name="quantidadeVendida" type="number" min="0" step="0.01" value="0"></div>
      <div class="field"><label for="quick-production-sale">Valor recebido (R$)</label><input id="quick-production-sale" name="valorVenda" type="number" min="0" step="0.01" value="0"></div>
      <div class="field" id="quick-animal-feed-field"><label for="quick-production-animal-feed">Alimentação animal (colheitas)</label><input id="quick-production-animal-feed" name="quantidadeAlimentacaoAnimal" type="number" min="0" step="0.01" value="0"></div>
      <div class="field"><label for="quick-production-stored">Armazenada</label><input id="quick-production-stored" name="quantidadeArmazenada" type="number" min="0" step="0.01" value="0"></div>
      <div class="field"><label for="quick-production-loss">Perdida</label><input id="quick-production-loss" name="quantidadePerdida" type="number" min="0" step="0.01" value="0"></div>
      <div class="field full"><label class="checkbox-field"><input name="lancarVendaFinanceiro" type="checkbox" value="true"> Lançar receita de venda no Financeiro</label></div>
      <p class="form-note">A quantidade destinada deve fechar com o total colhido/coletado. A alimentação animal é transferência interna.</p>`;
  }

  function saveQuick(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    let quickMovementCount = 0;
    if (selectedQuickType === "movimentacao") {
      const record = {
        id: uid(), data: values.data, tipo: values.tipo, origem: values.origem, categoria: values.categoria,
        situacao: values.situacao, valor: Number(values.valor), descricao: values.descricao || values.categoria
      };
      if (record.tipo === "saida") {
        record.formaPagamento = values.formaPagamento || "Dinheiro / Pix";
        record.condicaoPagamento = values.condicaoPagamento || "À vista";
        record.totalParcelas = record.condicaoPagamento === "Parcelado" ? Number(values.totalParcelas) : 1;
      }
      try {
        const savedRecords = movementRecords(record);
        db.movimentacoes.push(...savedRecords);
        quickMovementCount = savedRecords.length;
      } catch (error) {
        showToast(error.message, true);
        return;
      }
    } else if (selectedQuickType === "atividade") {
      db.atividadesFisicas.push(auditRecord({
        id: uid(), data: values.data, tipo: values.tipo, tarefa: values.tarefa,
        minutosAtivos: Number(values.minutosAtivos), intensidade: values.intensidade,
        fortalecimento: values.fortalecimento === "true"
      }));
    } else {
      const [sourceType, sourceId] = (values.vinculo || "").split("|");
      const quantity = Number(values.quantidade || 0);
      const allocations = ["consumoFamilia", "quantidadeVendida", "quantidadeAlimentacaoAnimal", "quantidadeArmazenada", "quantidadePerdida"].reduce((sum, key) => sum + Number(values[key] || 0), 0);
      if (Math.abs(quantity - allocations) > 0.001) {
        showToast("A soma dos destinos deve ser igual à quantidade colhida/coletada.", true);
        return;
      }
      if (sourceType === "plantio") {
        const record = auditRecord({
          id: uid(), plantioId: sourceId, data: values.data, quantidade: quantity, unidade: values.unidade,
          consumoFamilia: Number(values.consumoFamilia || 0), quantidadeVendida: Number(values.quantidadeVendida || 0),
          valorVenda: Number(values.valorVenda || 0), quantidadeAlimentacaoAnimal: Number(values.quantidadeAlimentacaoAnimal || 0),
          quantidadeArmazenada: Number(values.quantidadeArmazenada || 0), quantidadePerdida: Number(values.quantidadePerdida || 0),
          lancarVendaFinanceiro: values.lancarVendaFinanceiro === "true"
        });
        if (record.lancarVendaFinanceiro) {
          record.financeiroVendaId = syncLinkedMovement(record, "colheita-venda", {
            data: record.data, tipo: "entrada", categoria: "Venda de Produção", valor: record.valorVenda,
            descricao: `Venda de colheita · ${harvestPlant(record)?.cultura || "produção"}`
          });
        }
        db.colheitas.push(record);
      } else if (sourceType === "criacao") {
        const record = auditRecord({
          id: uid(), criacaoId: sourceId, data: values.data, produto: values.produto || "Ovos", quantidade: quantity,
          unidade: values.unidade, consumoFamilia: Number(values.consumoFamilia || 0),
          quantidadeVendida: Number(values.quantidadeVendida || 0), valorVenda: Number(values.valorVenda || 0),
          quantidadeArmazenada: Number(values.quantidadeArmazenada || 0), quantidadePerdida: Number(values.quantidadePerdida || 0),
          quantidadeAlimentacaoAnimal: 0, custoExterno: 0, alimentoProprioQuantidade: 0, minutosManejo: 0,
          lancarVendaFinanceiro: values.lancarVendaFinanceiro === "true"
        });
        if (record.lancarVendaFinanceiro) {
          record.financeiroVendaId = syncLinkedMovement(record, "producao-animal-venda", {
            data: record.data, tipo: "entrada", categoria: "Venda de Produção", valor: record.valorVenda,
            descricao: `Venda de ${record.produto}`
          });
        }
        db.producaoAnimal.push(record);
      } else {
        showToast("Selecione um plantio ou uma criação antes de registrar.", true);
        return;
      }
    }
    saveDB();
    $("#quick-dialog").close();
    render();
    showToast(selectedQuickType === "movimentacao" ? quickMovementCount > 1 ? `${quickMovementCount} parcelas registradas.` : "Movimentação registrada." : selectedQuickType === "atividade" ? "Atividade registrada." : "Colheita / produção registrada.");
  }

  function closeMenu() {
    document.body.classList.remove("menu-open");
    $("#menu-button").setAttribute("aria-expanded", "false");
  }

  function setActiveProfile(user) {
    if (!USERS.includes(user)) return;
    activeUser = user;
    sessionStorage.setItem(PROFILE_KEY, user);
    $("#active-profile-select").value = user;
    $("#profile-dialog").close();
    render();
  }

  function initialize() {
    try {
      db = loadDB();
    } catch (error) {
      console.error("Não foi possível ler os dados locais do Laboratório da Chácara.", error);
      db = defaults();
      $("#main-content").innerHTML = `<section class="panel"><h1>Não foi possível abrir os dados</h1><p class="page-subtitle">O armazenamento local contém um JSON inválido ou está indisponível. Nenhum dado foi sobrescrito. Consulte o console do navegador para detalhes.</p></section>`;
      showToast("Falha ao carregar os dados locais. Nenhum dado foi sobrescrito.", true);
      return;
    }
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === "dark") document.documentElement.dataset.theme = "dark";
    const savedProfile = sessionStorage.getItem(PROFILE_KEY);
    activeUser = USERS.includes(savedProfile) ? savedProfile : "";
    $("#active-profile-select").value = activeUser || "";
    $("#active-profile-select").addEventListener("change", (event) => setActiveProfile(event.target.value));
    $$("[data-select-profile]").forEach((button) => button.addEventListener("click", () => setActiveProfile(button.dataset.selectProfile)));
    $("#profile-dialog").addEventListener("cancel", (event) => {
      if (!activeUser) event.preventDefault();
    });
    if (!location.hash) location.hash = "#/inicio";
    render();
    if (!activeUser) $("#profile-dialog").showModal();
    updateBackupWarning();

    window.addEventListener("hashchange", render);
    $("#menu-button").addEventListener("click", () => {
      const open = document.body.classList.toggle("menu-open");
      $("#menu-button").setAttribute("aria-expanded", String(open));
    });
    $("#sidebar-scrim").addEventListener("click", closeMenu);
    $("#theme-toggle").addEventListener("click", () => {
      const dark = document.documentElement.dataset.theme !== "dark";
      if (dark) document.documentElement.dataset.theme = "dark";
      else delete document.documentElement.dataset.theme;
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    });
    $("#export-button").addEventListener("click", () => exportJSON(false));
    $("#recent-export-button").addEventListener("click", () => exportJSON(true));
    $("#warning-export").addEventListener("click", () => exportJSON(false));
    $("#import-button").addEventListener("click", () => $("#import-file").click());
    $("#import-file").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        mergeImport(JSON.parse(await file.text()));
      } catch (error) {
        console.error("Falha na importação/mesclagem do backup.", error);
        showToast(`Importação não concluída: ${error.message}`, true);
      } finally {
        event.target.value = "";
      }
    });
    $("#quick-open").addEventListener("click", () => {
      selectedQuickType = "movimentacao";
      updateQuickForm();
      $("#quick-dialog").showModal();
    });
    $("#quick-form").addEventListener("submit", saveQuick);
    $$(".quick-tab").forEach((tab) => tab.addEventListener("click", () => {
      selectedQuickType = tab.dataset.quickType;
      updateQuickForm();
    }));
    $$("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => $("#quick-dialog").close()));
    $("#quick-dialog").addEventListener("click", (event) => {
      if (event.target === $("#quick-dialog")) $("#quick-dialog").close();
    });
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.protocol === "http:")) {
      navigator.serviceWorker.register("./sw.js").catch((error) => {
        console.error("Não foi possível registrar o service worker do Laboratório da Chácara.", error);
        showToast("O modo offline não pôde ser ativado neste momento.", true);
      });
    }
  }

  function updateQuickForm() {
    $$(".quick-tab").forEach((tab) => {
      const active = tab.dataset.quickType === selectedQuickType;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    if (selectedQuickType === "movimentacao") {
      quickMovementFields();
    } else if (selectedQuickType === "atividade") {
      quickActivityFields();
    } else {
      $("#quick-fields").innerHTML = quickHarvestFields();
      $("#quick-production-type").addEventListener("change", (event) => {
        const type = event.target.value;
        $("#quick-production-link").innerHTML = quickProductionLinkOptions(type);
        $("#quick-product-field").hidden = type !== "animal";
        $("#quick-animal-feed-field").hidden = type === "animal";
        $("#quick-production-unit").value = type === "animal" ? "dúzia" : "kg";
      });
      $("#quick-production-type").dispatchEvent(new Event("change"));
    }
  }

  initialize();
})();
