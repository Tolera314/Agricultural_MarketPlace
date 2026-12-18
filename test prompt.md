# AgriMarket Mobile App — Visual Design Reference and Implementation Instructions

## 1. Main Instruction

Continue developing the AgriMarket mobile application according to my previous complete development prompt.

I have provided a generated AgriMarket mobile application design image. **Use that image as the primary visual reference for the mobile application's UI/UX design.**

The image demonstrates the visual direction I want:
- Modern agricultural marketplace interface.
- Professional green-and-white agricultural branding.
- Clean, simple, and attractive mobile screens.
- Product images presented in attractive cards.
- Easy navigation and clear information hierarchy.
- Professional farmer, buyer, and delivery experiences.

Do not simply create a screenshot or static reproduction of the reference image. Implement real, interactive React Native screens that follow its visual direction.

## 2. Design Reference — Follow the Image

Use the following design characteristics throughout the mobile application.

### Branding and Colors
- Use the existing AgriMarket logo and brand assets from the repository.
- Use agricultural green as the primary brand color.
- Use white and light cream backgrounds.
- Use dark green for important headings and navigation elements.
- Use light green for backgrounds, product highlights, and status indicators.
- Use subtle shadows, rounded cards, and consistent spacing.
- Maintain good contrast and readable typography.

Important: First inspect the existing website's actual design system. Preserve its established brand colors, logo, typography, and components. Use the generated image as a visual direction, not as permission to replace the website's existing identity with unrelated styling.

### Buyer Screens

Implement the following screens following the reference image:

1. **Buyer Home**
   - AgriMarket logo and notification icon.
   - Delivery location selector.
   - Product search bar.
   - Agricultural promotional banner.
   - Product category icons.
   - Nearby agricultural products.
   - Product cards with images, prices, distances, and verification indicators.
   - Bottom navigation.

2. **Marketplace**
   - Search products.
   - Category filters.
   - Nearby products.
   - Price sorting.
   - Product images.
   - Farmer verification indicators.
   - Product prices in ETB.

3. **Product Details**
   - Large product image.
   - Product name and description.
   - Farmer information and verification status.
   - Product location and distance.
   - Quality grade.
   - Harvest date, when available.
   - Available quantity.
   - Price per unit in ETB.
   - Quantity selector.
   - Add to Cart button.

4. **Shopping Cart and Checkout**
   - Product thumbnails.
   - Product names and quantities.
   - Increase/decrease quantity controls.
   - Remove product option.
   - Delivery address.
   - Delivery method.
   - Itemized order summary.
   - Product subtotal.
   - Delivery fee.
   - Platform fee and other applicable charges.
   - Final total in ETB.
   - Confirm Order button.

5. **Order Tracking**
   - Delivery map where supported.
   - Pickup and destination information.
   - Delivery worker information.
   - Order progress timeline.
   - Awaiting Pickup.
   - Accepted.
   - Picked Up.
   - In Transit.
   - Delivered.
   - Contact options where supported.

### Farmer Screens

Create a professional farmer experience consistent with the reference image.

1. Farmer dashboard.
2. Sales overview.
3. Active and pending orders.
4. Product management.
5. Add product.
6. Edit product.
7. Product image upload.
8. Product availability.
9. Order details.
10. Order status management.
11. Farmer profile.
12. Farm location and verification information.

The farmer dashboard should use attractive summary cards, product images, recent orders, and a clear Add Product button.

### Driver Screens

Create a simple, practical delivery-worker interface.

1. Driver dashboard.
2. Available delivery requests, if supported.
3. Assigned deliveries.
4. Delivery details.
5. Pickup location.
6. Buyer delivery location.
7. Navigation.
8. Delivery status updates.
9. Delivery history.
10. Earnings overview, if supported.
11. Driver profile and vehicle information.

Prioritize usability because drivers may use the application while working.

## 3. Navigation and User Experience

Use Expo Router and role-based navigation.

- Farmer accounts should access Farmer screens.
- Buyer accounts should access Buyer screens.
- Driver accounts should access Driver screens.
- Admin and Super Admin should continue using the existing Next.js website.

Use suitable bottom-tab navigation for the main mobile screens.

Keep navigation consistent, simple, and intuitive.

Make sure users can easily access Home, Marketplace, Orders, Notifications, and Profile according to their role.

## 4. Functional Requirements — Very Important

The design must be connected to the actual existing AgriMarket backend.

Do not create decorative buttons that do nothing.

Examples:

- Search must retrieve real products.
- Product cards must open actual product details.
- Add to Cart must perform the supported cart operation.
- Confirm Order must use the actual order API.
- Add Product must save a product through the backend.
- Edit Product must update the existing database record.
- Delivery status buttons must call authorized backend endpoints.
- Notifications must use available backend notification functionality.
- Profile information must come from the authenticated user.

Do not use fake statistics, fake orders, fake payments, or fake delivery information when real backend data is available.

If an API is missing, document the missing functionality and propose the smallest safe backend change.

## 5. Design Quality Requirements

The finished mobile application should look like a professional agricultural marketplace.

Follow these principles:

- Consistent design across all three roles.
- Reusable React Native components.
- High-quality product images.
- Attractive product cards.
- Clean forms and input fields.
- Rounded buttons and cards.
- Appropriate icons.
- Clear typography.
- Responsive layouts for different Android screen sizes.
- Proper loading, error, and empty states.
- Confirmation dialogs for destructive operations.
- Comfortable touch targets.
- Smooth but lightweight transitions.

Avoid overcrowded screens, excessive animations, inconsistent colors, and unnecessary visual elements.

## 6. Implementation Rules

Continue following every technical and development requirement in my previous complete prompt.

In particular:

- Inspect the existing repository before making changes.
- Preserve the existing Next.js website.
- Preserve the existing Express backend.
- Reuse the existing PostgreSQL database and Prisma models.
- Create the mobile application inside `mobile/`.
- Use React Native, Expo, TypeScript, and Expo Router.
- Reuse existing API endpoints and business logic.
- Implement secure authentication and role-based navigation.
- Do not create a duplicate backend or database.
- Do not overwrite unrelated files or other team members' work.
- Test actual functionality after implementation.

## 7. Required Working Process

Follow this implementation sequence:

**Stage 1 — Inspect**

Study the existing repository, API endpoints, database schema, authentication, website branding, and supplied mobile design reference.

**Stage 2 — Report**

Present:
- Existing project structure.
- Available APIs.
- Existing design system.
- Missing APIs.
- Proposed mobile architecture.
- Implementation plan.

**Stage 3 — Setup**

Create the Expo application inside `mobile/` and configure navigation, dependencies, environment variables, and reusable design components.

**Stage 4 — Authentication**

Implement login, session management, and role-based navigation.

**Stage 5 — Buyer Application**

Implement the Buyer screens following the provided design reference.

**Stage 6 — Farmer Application**

Implement the Farmer screens following the same visual identity.

**Stage 7 — Driver Application**

Implement the Driver screens with practical delivery workflows.

**Stage 8 — Integration and Testing**

Connect every supported feature to the existing backend and test real workflows.

**Stage 9 — Android Build**

Prepare the Android APK configuration and document how to build and install it.

At the end of each stage, report:
- What was completed.
- Files created or modified.
- What works.
- What remains.
- Errors or missing functionality.

## 8. Final Expected Result

Deliver a fully functional AgriMarket Android application with three user experiences:

1. Farmer Application.
2. Buyer Application.
3. Driver Application.

The application must follow the supplied mobile design image, maintain the existing website's AgriMarket branding, and use the existing backend and PostgreSQL database.

**Remember: The supplied image defines the visual direction. My previous complete development prompt defines the technical requirements and business functionality. Both must be followed.**

Do not stop after creating attractive UI screens. Continue implementing and testing the actual application workflows.