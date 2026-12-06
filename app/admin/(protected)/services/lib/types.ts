export type Service = {
  id: string;
  name: string;
  slug: string;
  category: string;
  categoryId: string | null;
  description: string;
  startingPrice: number | null;
  currency: string;
  imageUrl: string;
  /** Where the gallery button goes: "" for the category's main page, or "<discipline>/<tag slug>". */
  workPage: string;
  isActive: boolean;
  isArchived: boolean;
  order: number;
  inquiriesCount: number;
  updatedAt: string | null;
};

export type ServiceCategory = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  order: number;
};