/** API báo cáo quản trị. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf, requirePermission } from '../../core/auth.js';
import { ok, queryBool } from '../../core/http.js';
import { reportService } from './report.service.js';
import { EXPENSE_GROUPS, type ExpenseGroup } from './control-reports.js';
import { date, branchCodes, tags } from './report-params.js';

/** Báo cáo quản trị: chi phí theo khoản mục, lãi lỗ hợp đồng, tuổi nợ, kiểm tra chứng từ. */
export async function controlReportRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const pre = requirePermission('reports:read');
  const ranged = z.object({ from: date, to: date, branchCodes });

  r.get('/api/v1/reports/expense-by-dimension', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Chi phí theo khoản mục, bộ phận, hợp đồng',
      querystring: ranged.extend({
        account: z.string().trim().min(1).default('64').describe('Đầu số tài khoản chi phí'),
        groupBy: z.string().default('costItem').transform((s) => s.split(',').map((x) => x.trim()).filter((x): x is ExpenseGroup => (EXPENSE_GROUPS as readonly string[]).includes(x))).describe('Gom theo: costItem, department, contract, employee, case, project, capitalSource, account (cách nhau dấu phẩy)'),
      }),
    },
    handler: async (req) => ok(await reportService.expenseByDimension(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/profit-by-contract', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Lãi lỗ theo hợp đồng',
      querystring: ranged.extend({ detail: queryBool.describe('true = chi tiết theo tài khoản'), contract: z.string().trim().optional().describe('Chỉ một hợp đồng') }),
    },
    handler: async (req) => ok(await reportService.profitByContract(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/aging', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Công nợ theo tuổi nợ',
      querystring: z.object({ asOf: date, account: z.string().trim().min(1).default('131'), step: z.coerce.number().int().min(1).max(365).default(30), branchCodes }),
    },
    handler: async (req) => ok(await reportService.aging(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/aging-due', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Công nợ theo tuổi nợ (theo hạn thanh toán từng khoản)',
      querystring: z.object({
        asOf: date, account: z.string().trim().min(1).default('131'), step: z.coerce.number().int().min(1).max(365).default(30), branchCodes,
        partnerCode: z.string().trim().optional(), groupCode: z.string().trim().optional().describe('Nhóm đối tượng'),
      }),
    },
    handler: async (req) => ok(await reportService.agingByDue(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/debt-by-term', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Sổ công nợ theo hạn thanh toán (theo chứng từ, kèm phiếu thanh toán)',
      querystring: z.object({ from: date, to: date, account: z.string().trim().min(1).default('131'), branchCodes, partnerCode: z.string().trim().optional(), groupCode: z.string().trim().optional() }),
    },
    handler: async (req) => ok(await reportService.debtByTerm(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/debt-by-employee', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Công nợ theo nhân viên',
      querystring: ranged.extend({
        account: z.string().trim().min(1).default('131').describe('Đầu số tài khoản công nợ'),
        employee: z.string().trim().optional().describe('Mã nhân viên; chuỗi rỗng = các dòng chưa gắn nhân viên'),
      }),
    },
    handler: async (req) => ok(await reportService.debtByEmployee(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/debt-by-item', {
    preHandler: pre,
    schema: {
      tags,
      summary: 'Công nợ theo mặt hàng',
      querystring: ranged.extend({
        account: z.string().trim().min(1).default('131').describe('Đầu số tài khoản công nợ'),
        partnerCode: z.string().trim().optional(),
      }),
    },
    handler: async (req) => ok(await reportService.debtByItem(authOf(req), req.query)),
  });

  r.get('/api/v1/reports/document-checks', {
    preHandler: pre,
    schema: { tags, summary: 'Kiểm tra chứng từ, hoá đơn', querystring: z.object({ from: date, to: date, branchCodes }) },
    handler: async (req) => ok(await reportService.documentChecks(authOf(req), req.query)),
  });
}
