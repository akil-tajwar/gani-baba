import { z } from 'zod'

// ---------- User ----------

export type UserType = {
  userId: number;
  username: string;
  phone: string;
  email?: string | null;
  fullName?: string | null;
  roleId?: number | null;
};

// ---------- Register ----------

export const RegisterRequestSchema = z
  .object({
    username: z.string().min(1, "Username is required"),
    phone: z
      .string()
      .min(1, "Phone is required")
      .regex(/^[0-9]{10,15}$/, "Invalid phone number"),
    email: z
      .string()
      .email("Invalid email address")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z
      .string()
      .min(8, "Confirm password must be at least 8 characters"),
    fullName: z.string().optional(),
    division: z.string().optional(),
    district: z.string().optional(),
    address: z.string().optional(),
    active: z.boolean().default(true),
    roleId: z.number().default(2),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const RegisterResponseSchema = z.object({
  status: z.literal("success"),
  data: z.object({
    user: z.object({
      username: z.string(),
      phone: z.string(),
      email: z.string().email().nullable().optional(),
      roleId: z.number().nullable(),
      active: z.boolean(),
      fullName: z.string().nullable().optional(),
      division: z.string().nullable().optional(),
      district: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
    }),
    otpSent: z.boolean().optional(),
  }),
});

export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

// ---------- Sign In ----------
export const SignInRequestSchema = z.object({
  phone: z
    .string()
    .min(1, "Phone is required")
    .regex(/^[0-9]{10,15}$/, "Invalid phone number"),
  password: z.string().min(1, "Password is required"),
});
export type SignInRequest = z.infer<typeof SignInRequestSchema>;

export const SignInResponseSchema = z.object({
  data: z.object({
    token: z.string(),
    user: z.object({
      userId: z.number(),
      username: z.string(),
      phone: z.string(),
      role: z.number().optional(),
    }),
  }),
});
export type SignInResponse = z.infer<typeof SignInResponseSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters'),
    confirmNewPassword: z
      .string()
      .min(8, 'Confirm new password must be at least 8 characters'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "New passwords don't match",
    path: ['confirmNewPassword'],
  })
export type ChangePasswordRequest = z.infer<typeof changePasswordSchema>

// ---------------------------------------------------------------------
// Catalog types (shapes match the backend: flat category / brand / product)
// ---------------------------------------------------------------------
export const categorySchema = z.object({
  categoryId: z.number().int().optional(),
  name: z.string().min(1, 'Name is required').max(100),
})
export type CreateCategoryType = z.infer<typeof categorySchema>
export type GetCategoryType = z.infer<typeof categorySchema>

export const brandSchema = z.object({
  brandId: z.number().int().optional(),
  name: z.string().min(1, 'Name is required').max(100),
})
export type CreateBrandType = z.infer<typeof brandSchema>
export type GetBrandType = z.infer<typeof brandSchema>

export const couponTypeSchema = z.enum(["amount", "percentage"]);
export type CouponType = z.infer<typeof couponTypeSchema>;

export const couponSchema = z.object({
  couponId: z.number().int().positive(),
  code: z.string().min(1).max(50),
  couponType: z.enum(["amount", "percentage"]),
  discount: z.number().int(),
  maxDiscount: z.number().int().nullable(),
  minimumOrder: z.number().int().min(0),
  fromDate: z.string(),
  toDate: z.string().nullable(),
  isActive: z.boolean(),
  createdBy: z.number().int().positive(),
  createdAt: z.date().nullable(),
  updatedBy: z.number().int().positive().nullable(),
  updatedAt: z.date().nullable(),
});
export type CreateCouponType = z.infer<typeof couponSchema>
export type GetCouponType = z.infer<typeof couponSchema>

// Body sent (as JSON string in the `product` form field) when creating / updating
export const productSchema = z.object({
  productId: z.number().optional(),
  productCode: z.string().max(20).optional(),
  name: z.string().min(1, 'Name is required').max(150),
  description: z.string().nullable().optional(),
  price: z.number().int().nonnegative(),
  discount: z.number().int().min(0).max(100).default(0),
  categoryId: z.number(),
  brandId: z.number().nullable().optional(),
  isAvailable: z.boolean().default(true),
  // returned by the API (read-only)
  photoUrl: z.string().optional(),
  categoryName: z.string().optional(),
  brandName: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
})
export type CreateProductType = z.infer<typeof productSchema>
export type GetProductType = z.infer<typeof productSchema>

export type PaymentMethod = 'bkash' | 'nagad' | 'rocket' | 'cod'

// ============================================================
// CREATE — payload the client sends
// ============================================================
export const createOrderSchema = z.object({
  orderMaster: z.object({
    couponId: z.number().int().nullable().optional(),
    fullName: z.string().max(255),
    division: z.string().max(15),
    district: z.string().max(15),
    address: z.string().max(100),
    phone: z.string().max(14),
    email: z.string().max(50).nullable().optional(),
    method: z.enum(['bkash', 'nagad', 'rocket', 'cod']),
    billingPhone: z.string().max(14).optional(),
    transactionId: z.string().max(255).nullable().optional(),
    totalAmount: z.number().int().nonnegative(), // client-claimed total, server cross-checks
    discountAmount: z.number().int().nonnegative().optional(),
  }),

  orderDetails: z
    .array(
      z.object({
        productId: z.number().int(),
        quantity: z.number().int().min(1).default(1),
        amount: z.number().int().nonnegative(),
      })
    )
    .min(1, 'Order must contain at least one item'),

  otpCode: z.string().min(1).optional(), // required for guests; optional for logged-in users
})

export type CreateOrderType = z.infer<typeof createOrderSchema>

// ============================================================
// GET — response shape (DB rows + joined productName)
// ============================================================
export const getOrderSchema = z.object({
  orderMaster: z.object({
    ordersMasterId: z.number(),
    userId: z.number().nullable(),
    couponId: z.number().nullable(),
    fullName: z.string(),
    division: z.string(),
    district: z.string(),
    address: z.string(),
    phone: z.string(),
    email: z.string().nullable(),
    status: z.enum(['pending', 'confirmed', 'delivered']),
    method: z.enum(['bkash', 'nagad', 'rocket', 'cod']),
    billingPhone: z.string(),
    transactionId: z.string(),
    totalAmount: z.number(),
    createdBy: z.number().nullable(),
    createdAt: z.string().nullable(),
    updatedBy: z.number().nullable().optional(),
    updatedAt: z.string().nullable().optional(),
  }),

  orderDetails: z.array(
    z.object({
      ordersDetailsId: z.number(),
      ordersMasterId: z.number().nullable(),
      productId: z.number(),
      productName: z.string().nullable().optional(),
      photoUrl: z.string().nullable().optional(),
      quantity: z.number(),
      amount: z.number(),
      createdBy: z.number().nullable(),
      createdAt: z.string().nullable(),
      updatedBy: z.number().nullable().optional(),
      updatedAt: z.string().nullable().optional(),
    })
  ),
})

export type GetOrderType = z.infer<typeof getOrderSchema>

// ============================================================
// Convenience exports for arrays (used by API helpers)
// ============================================================
export type GetOrdersResponse = GetOrderType[]

export const userSchema = z.object({
  userId: z.number().optional(), // auto increment
  username: z.string(),
  email: z.string(),
  password: z.string(),
  active: z.boolean(),
  roleId: z.number(),
  fullName: z.string(),
  phone: z.string(),
  division: z.string(),
  district: z.string(),
  address: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type GetUsersType = z.infer<typeof userSchema> & {
  roleName: string
}

export const dashboardRangeSchema = z.enum(['7D', '15D', '1M', '3M', '6M', '1Y'])
export type DashboardRange = z.infer<typeof dashboardRangeSchema>

export const dashboardPeriodStatsSchema = z.object({
  revenue: z.number(),
  totalOrders: z.number(),
  soldOrders: z.number(),
  pendingOrders: z.number(),
  confirmedOrders: z.number(),
  deliveredOrders: z.number(),
  pendingValue: z.number(),
  itemsSold: z.number(),
  averageOrderValue: z.number(),
  newCustomers: z.number(),
})
export type DashboardPeriodStats = z.infer<typeof dashboardPeriodStatsSchema>

export const dashboardOverviewSchema = z.object({
  range: dashboardRangeSchema,
  from: z.string(),
  to: z.string(),
  bucket: z.enum(['day', 'week', 'month']),

  summary: z.object({
    current: dashboardPeriodStatsSchema,
    previous: dashboardPeriodStatsSchema,
  }),

  catalog: z.object({
    products: z.number(),
    unavailableProducts: z.number(),
    categories: z.number(),
    brands: z.number(),
    customers: z.number(),
  }),

  salesTrend: z.array(
    z.object({
      date: z.string(),
      revenue: z.number(),
      orders: z.number(),
    })
  ),

  ordersByStatus: z.array(
    z.object({
      status: z.string().nullable(),
      count: z.number(),
    })
  ),

  paymentMethods: z.array(
    z.object({
      method: z.string(),
      count: z.number(),
      revenue: z.number(),
    })
  ),

  topProducts: z.array(
    z.object({
      productId: z.number(),
      name: z.string(),
      photoUrl: z.string(),
      brandName: z.string().nullable(),
      quantity: z.number(),
      revenue: z.number(),
    })
  ),

  topCategories: z.array(
    z.object({
      categoryId: z.number(),
      name: z.string(),
      quantity: z.number(),
      revenue: z.number(),
    })
  ),

  topBrands: z.array(
    z.object({
      brandId: z.number(),
      name: z.string(),
      quantity: z.number(),
      revenue: z.number(),
    })
  ),

  recentOrders: z.array(
    z.object({
      ordersMasterId: z.number(),
      fullName: z.string(),
      totalAmount: z.number(),
      status: z.string().nullable(),
      method: z.string(),
      createdAt: z.string().nullable(),
    })
  ),
})
export type DashboardOverviewType = z.infer<typeof dashboardOverviewSchema>