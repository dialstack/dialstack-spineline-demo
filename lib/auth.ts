import Practice from '../app/models/practice';
import { AuthOptions, User } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import dbConnect from '@/lib/dbConnect';
import logger from '@/lib/logger';

/**
 * Validates credentials and returns the user if valid.
 * Used by the login and updateemail providers and the mobile login route.
 */
export async function validateCredentials(
  email: string | undefined,
  password: string | undefined
): Promise<(User & { dialstackAccountId: string }) | null> {
  if (!email) {
    logger.info('Could not find an email for provider');
    return null;
  }

  const user = await Practice.findByEmail(email);
  if (!user) {
    return null;
  }

  const isValid = await Practice.validatePassword(user, password);
  if (!isValid) {
    logger.info('Invalid password');
    return null;
  }

  return {
    id: user.id?.toString(),
    email: user.email,
    dialstackAccountId: user.dialstack_account_id,
  } as User & { dialstackAccountId: string };
}

export const authOptions: AuthOptions = {
  session: {
    strategy: 'jwt',
  },

  pages: {
    signIn: '/login',
    signOut: '/',
  },

  callbacks: {
    async signIn({ user }) {
      logger.info({ userId: user.id }, 'Signing in user');
      return true;
    },

    async session({ session, token }) {
      session.user.email = token.email;
      session.user.dialstackAccountId = token.user.dialstackAccountId;

      logger.debug({ userId: token.sub }, 'Got session for user');

      return session;
    },

    async jwt({ token, trigger, user }) {
      if (trigger === 'update') {
        logger.info({ userId: token.sub }, 'Updating session');
      }
      if (user) {
        token.user = { ...token.user, ...user };
      }
      return token;
    },
  },

  providers: [
    CredentialsProvider({
      id: 'updateemail',
      name: 'Email',
      credentials: {
        email: {},
        password: {},
      },
      async authorize(credentials) {
        await dbConnect();
        try {
          return await validateCredentials(credentials?.email, credentials?.password);
        } catch (err) {
          logger.warn({ err }, 'Got an error authorizing a user during email update');
          return null;
        }
      },
    }),
    CredentialsProvider({
      id: 'login',
      name: 'Email & Password',
      credentials: {
        email: {},
        password: {},
      },
      async authorize(credentials) {
        await dbConnect();
        try {
          return await validateCredentials(credentials?.email, credentials?.password);
        } catch (err) {
          logger.warn({ err }, 'Got an error authorizing a user during login');
          return null;
        }
      },
    }),
  ],
};
