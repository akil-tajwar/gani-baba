import { db } from "../config/database";
import {
  productsModel,
  categoriesModel,
  brandsModel,
  ordersDetailsModel,
} from "../schemas";
import { withSavedPhoto } from "../middlewares/upload";
import { ConflictError, NotFoundError } from "./utils/errors.utils";
import { eq } from "drizzle-orm";

export interface ProductInput {
  productCode?: string;
  name: string;
  description?: string | null;
  price: number;
  discount?: number;
  categoryId: number;
  brandId?: number | null;
  isAvailable?: boolean;
}

const buildPhotoUrl = (filename: string) => {
  const baseUrl = process.env.API_BASE_URL || "http://localhost:4000";
  return `${baseUrl}/uploads/${filename}`;
};

// Shared select shape for list + detail
const productSelect = {
  productId: productsModel.productId,
  productCode: productsModel.productCode,
  name: productsModel.name,
  description: productsModel.description,
  price: productsModel.price,
  discount: productsModel.discount,
  photoUrl: productsModel.photoUrl,
  isAvailable: productsModel.isAvailable,
  createdAt: productsModel.createdAt,
  updatedAt: productsModel.updatedAt,

  categoryId: productsModel.categoryId,
  categoryName: categoriesModel.name,

  brandId: productsModel.brandId,
  brandName: brandsModel.name,
};

// ======================================================
// CREATE PRODUCT
// ======================================================
export const createProduct = async (
  data: ProductInput,
  file: Express.Multer.File,
  userId: number
) => {
  return await withSavedPhoto(file, async (filename) => {
    const [created] = await db
      .insert(productsModel)
      .values({
        ...data,
        photoUrl: buildPhotoUrl(filename),
        createdBy: userId,
      })
      .returning();

    return created;
  });
};

// ======================================================
// GET ALL PRODUCTS (optionally by category)
// ======================================================
export const getProducts = async (categoryId?: number) => {
  return await db
    .select(productSelect)
    .from(productsModel)
    .innerJoin(
      categoriesModel,
      eq(productsModel.categoryId, categoriesModel.categoryId)
    )
    .leftJoin(brandsModel, eq(productsModel.brandId, brandsModel.brandId))
    .where(categoryId ? eq(productsModel.categoryId, categoryId) : undefined);
};

// ======================================================
// GET PRODUCT BY ID
// ======================================================
export const getProductById = async (id: number) => {
  const [product] = await db
    .select(productSelect)
    .from(productsModel)
    .innerJoin(
      categoriesModel,
      eq(productsModel.categoryId, categoriesModel.categoryId)
    )
    .leftJoin(brandsModel, eq(productsModel.brandId, brandsModel.brandId))
    .where(eq(productsModel.productId, id))
    .limit(1);

  return product ?? null;
};

// ======================================================
// UPDATE PRODUCT (image replaced only if a new file is sent)
// ======================================================
export const updateProduct = async (
  productId: number,
  data: Partial<ProductInput>,
  file: Express.Multer.File | undefined,
  userId: number
) => {
  const save = async (filename?: string) => {
    const [updated] = await db
      .update(productsModel)
      .set({
        ...data,
        ...(filename ? { photoUrl: buildPhotoUrl(filename) } : {}), // only when a new file is uploaded
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(productsModel.productId, productId))
      .returning();
    // Thrown so a photo for a missing product is not kept
    if (!updated) throw NotFoundError("Product not found");
    return updated;
  };

  return file ? await withSavedPhoto(file, save) : await save();
};

// ======================================================
// DELETE PRODUCT
// ======================================================
export const deleteProduct = async (id: number) => {
  return await db.transaction(async (tx) => {
    // Locking the row stops anything new from referencing it meanwhile
    await tx
      .select({ id: productsModel.productId })
      .from(productsModel)
      .where(eq(productsModel.productId, id))
      .for("update");

    const [inUse] = await tx
      .select({ id: ordersDetailsModel.productId })
      .from(ordersDetailsModel)
      .where(eq(ordersDetailsModel.productId, id))
      .limit(1);
    if (inUse) {
      throw ConflictError(
        "This product is part of past orders and cannot be deleted. Mark it as unavailable instead.",
      );
    }

    const [deleted] = await tx
      .delete(productsModel)
      .where(eq(productsModel.productId, id))
      .returning({ productId: productsModel.productId });

    if (!deleted) return null;

    return { message: "Product deleted successfully" };
  });
};